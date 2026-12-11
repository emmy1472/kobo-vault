"""Transaction PIN checks with attempt counting and a temporary lockout."""

from datetime import timedelta

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError


class PinLocked(APIException):
    status_code = 423
    default_code = "pin_locked"


def validate_pin_format(pin: str) -> str:
    pin = (pin or "").strip()
    if len(pin) != 4 or not pin.isdigit():
        raise ValidationError({"pin": "PIN must be exactly 4 digits."})
    if pin in {"0000", "1111", "1234", "4321"} and not settings.DEMO_MODE:
        raise ValidationError({"pin": "Choose a less predictable PIN."})
    return pin


def set_pin(user, pin: str) -> None:
    user.pin_hash = make_password(validate_pin_format(pin))
    user.pin_failed_attempts = 0
    user.pin_locked_until = None
    user.save(update_fields=["pin_hash", "pin_failed_attempts", "pin_locked_until"])


def verify_pin(user, pin: str) -> None:
    """Raise unless `pin` is right. Call it *before* opening the money-movement transaction:
    a failed attempt is committed on its own, so rolling back a transfer can't erase it."""
    from .models import User

    if not user.has_pin:
        raise PermissionDenied("Set a transaction PIN first (Settings → Security).")
    with transaction.atomic():
        fresh = User.objects.select_for_update().get(pk=user.pk)
        now = timezone.now()
        if fresh.pin_locked_until and fresh.pin_locked_until > now:
            mins = max(1, int((fresh.pin_locked_until - now).total_seconds() // 60) + 1)
            raise PinLocked(f"Too many wrong PINs. Try again in {mins} minute{'s' if mins != 1 else ''}.")
        if check_password(str(pin or ""), fresh.pin_hash):
            if fresh.pin_failed_attempts:
                fresh.pin_failed_attempts = 0
                fresh.pin_locked_until = None
                fresh.save(update_fields=["pin_failed_attempts", "pin_locked_until"])
            return
        fresh.pin_failed_attempts += 1
        left = settings.PIN_MAX_ATTEMPTS - fresh.pin_failed_attempts
        if left <= 0:
            fresh.pin_failed_attempts = 0
            fresh.pin_locked_until = now + timedelta(minutes=settings.PIN_LOCK_MINUTES)
        fresh.save(update_fields=["pin_failed_attempts", "pin_locked_until"])
    if left <= 0:
        raise PinLocked(f"Too many wrong PINs. Your PIN is locked for {settings.PIN_LOCK_MINUTES} minutes.")
    raise ValidationError({"pin": f"Wrong PIN. {left} attempt{'s' if left != 1 else ''} left."})
