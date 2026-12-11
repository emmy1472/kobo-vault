from django.test import SimpleTestCase, TestCase

from kobovault.observability import MASK, before_send


class SentryScrubbingTests(SimpleTestCase):
    def test_sensitive_fields_never_leave_the_server(self):
        event = {
            "request": {
                "data": {"account_number": "8123456789", "amount": "1500", "pin": "2580",
                         "nested": {"password": "hunter22", "bvn": "22212345678"}},
                "headers": {"Authorization": "Bearer abc.def", "Content-Type": "application/json"},
                "query_string": "page=2&token=xyz&nin=12345678901",
            },
            "exception": {"values": [{"stacktrace": {"frames": [
                {"vars": {"current_pin": "1111", "amount": "50"}},
            ]}}]},
            "breadcrumbs": {"values": [{"data": {"PAYSTACK_SECRET_KEY": "sk_test_x", "url": "/api/wallets/"}}]},
        }
        out = before_send(event)
        req = out["request"]
        self.assertEqual(req["data"]["pin"], MASK)
        self.assertEqual(req["data"]["nested"]["password"], MASK)
        self.assertEqual(req["data"]["nested"]["bvn"], MASK)
        self.assertEqual(req["data"]["account_number"], "8123456789")  # useful context survives
        self.assertEqual(req["headers"]["Authorization"], MASK)
        self.assertEqual(req["headers"]["Content-Type"], "application/json")
        self.assertEqual(req["query_string"], f"page=2&token={MASK}&nin={MASK}")
        self.assertEqual(out["exception"]["values"][0]["stacktrace"]["frames"][0]["vars"]["current_pin"], MASK)
        self.assertEqual(out["breadcrumbs"]["values"][0]["data"]["PAYSTACK_SECRET_KEY"], MASK)
        self.assertNotIn("2580", repr(out))
        self.assertNotIn("hunter22", repr(out))


class SecurityHeaderTests(TestCase):
    def test_api_responses_cannot_be_rendered_framed_or_cached(self):
        r = self.client.get("/api/health/")
        self.assertEqual(r.status_code, 200)
        self.assertIn("default-src 'none'", r["Content-Security-Policy"])
        self.assertEqual(r["Cache-Control"], "no-store")
        self.assertEqual(r["X-Content-Type-Options"], "nosniff")
        self.assertEqual(r["X-Frame-Options"], "DENY")

    def test_unknown_urls_answer_in_locked_down_json(self):
        from django.test import override_settings

        with override_settings(DEBUG=False):
            r = self.client.get("/api/no-such-thing/")
        self.assertEqual(r.status_code, 404)
        self.assertEqual(r["Content-Type"], "application/json")
        self.assertEqual(r.json(), {"detail": "Not found."})
        self.assertIn("default-src 'none'", r["Content-Security-Policy"])


class SentryTestEndpointTests(TestCase):
    def test_only_staff_can_trigger_the_test_error(self):
        from rest_framework.test import APIClient
        from users.models import User

        client = APIClient()
        self.assertEqual(client.post("/api/ops/sentry-test/").status_code, 401)
        client.force_authenticate(User.objects.create_user(email="c@x.io", password="pw-123456789", full_name="C"))
        self.assertEqual(client.post("/api/ops/sentry-test/").status_code, 403)


class CorsTracingHeaderTests(TestCase):
    def test_preflight_allows_sentry_tracing_headers(self):
        """Regression: enabling Sentry in the web app broke every API call at the CORS preflight."""
        from django.test import override_settings

        with override_settings(CORS_ALLOWED_ORIGINS=["https://kobo-vault-app.vercel.app"]):
            r = self.client.options(
                "/api/auth/login/",
                HTTP_ORIGIN="https://kobo-vault-app.vercel.app",
                HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
                HTTP_ACCESS_CONTROL_REQUEST_HEADERS="authorization,content-type,sentry-trace,baggage",
            )
        self.assertEqual(r.status_code, 200)
        allowed = r["Access-Control-Allow-Headers"].lower()
        for header in ("authorization", "content-type", "sentry-trace", "baggage"):
            self.assertIn(header, allowed)
