class ApiSecurityHeaders:
    """Locks down JSON/CSV API responses: nothing in them should ever run, render or be framed.

    HTML pages (Swagger docs, the Django admin) keep their own needs and are left alone.
    """

    API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        content_type = response.get("Content-Type", "")
        if not content_type.startswith("text/html"):
            response.setdefault("Content-Security-Policy", self.API_CSP)
            response.setdefault("Cache-Control", "no-store")  # balances and receipts must not be cached
        response.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        response.setdefault("Cross-Origin-Resource-Policy", "same-site")
        return response
