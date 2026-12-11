from django.contrib import admin

from .models import KYCProfile, User


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = ["email", "full_name", "kyc_tier", "is_staff", "is_demo", "date_joined"]
    search_fields = ["email", "full_name"]
    exclude = ["password", "pin_hash"]
    readonly_fields = ["last_login", "date_joined"]


@admin.register(KYCProfile)
class KYCAdmin(admin.ModelAdmin):
    list_display = ["user", "bvn_last4", "nin_last4", "tier2_verified_at", "tier3_verified_at"]
    exclude = ["bvn_hash", "nin_hash"]
