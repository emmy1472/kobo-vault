import hashlib
import hmac

from django.conf import settings
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.utils import timezone


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email, password=None, **extra):
        if not email:
            raise ValueError("Email is required")
        user = self.model(email=self.normalize_email(email).lower(), **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra):
        extra.update(is_staff=True, is_superuser=True)
        return self.create_user(email, password, **extra)


class User(AbstractBaseUser, PermissionsMixin):
    email = models.EmailField(unique=True)
    full_name = models.CharField(max_length=120)
    phone = models.CharField(max_length=20, blank=True)
    is_staff = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    is_demo = models.BooleanField(default=False)
    date_joined = models.DateTimeField(default=timezone.now)

    kyc_tier = models.PositiveSmallIntegerField(default=1)

    # Transaction PIN: hashed like a password, with a lockout after repeated failures.
    pin_hash = models.CharField(max_length=128, blank=True)
    pin_failed_attempts = models.PositiveSmallIntegerField(default=0)
    pin_locked_until = models.DateTimeField(null=True, blank=True)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["full_name"]

    def __str__(self):
        return self.email

    @property
    def has_pin(self) -> bool:
        return bool(self.pin_hash)

    @property
    def short_name(self) -> str:
        """'Adaeze Okafor' -> 'Adaeze O.' (what a sender sees when resolving an account)."""
        parts = self.full_name.split()
        if len(parts) < 2:
            return self.full_name
        return f"{parts[0]} {parts[-1][0]}."


def identity_hash(value: str) -> str:
    """Keyed hash of a BVN/NIN so we can detect re-use without ever storing the number."""
    return hmac.new(settings.SECRET_KEY.encode(), value.encode(), hashlib.sha256).hexdigest()


class KYCProfile(models.Model):
    """What a user has verified. Full BVN/NIN numbers are never stored: only a keyed hash and the last 4 digits."""

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="kyc")
    date_of_birth = models.DateField(null=True, blank=True)
    bvn_last4 = models.CharField(max_length=4, blank=True)
    bvn_hash = models.CharField(max_length=64, blank=True, db_index=True)
    nin_last4 = models.CharField(max_length=4, blank=True)
    nin_hash = models.CharField(max_length=64, blank=True, db_index=True)
    address = models.CharField(max_length=255, blank=True)
    tier2_verified_at = models.DateTimeField(null=True, blank=True)
    tier3_verified_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"KYC {self.user.email} (tier {self.user.kyc_tier})"
