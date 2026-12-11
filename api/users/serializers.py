from datetime import date

from django.contrib.auth import password_validation
from django.db import transaction
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from ledger.services import open_wallets

from .models import KYCProfile, User


class UserSerializer(serializers.ModelSerializer):
    account_number = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "email", "full_name", "phone", "kyc_tier", "has_pin", "is_staff", "is_demo", "account_number", "date_joined"]
        read_only_fields = ["id", "email", "kyc_tier", "has_pin", "is_staff", "is_demo", "account_number", "date_joined"]

    def get_account_number(self, user) -> str | None:
        acc = user.accounts.filter(asset_id="NGN").first()
        return acc.number if acc else None


class RegisterSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=120)
    email = serializers.EmailField()
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, min_length=8)

    def validate_full_name(self, v):
        v = " ".join(v.split())
        if len(v.split()) < 2:
            raise serializers.ValidationError("Enter your first and last name.")
        return v

    def validate_email(self, v):
        v = v.lower()
        if User.objects.filter(email=v).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return v

    def validate(self, data):
        password_validation.validate_password(data["password"], User(email=data["email"], full_name=data["full_name"]))
        return data

    @transaction.atomic
    def create(self, data):
        user = User.objects.create_user(data["email"], data["password"], full_name=data["full_name"], phone=data.get("phone", ""))
        KYCProfile.objects.create(user=user)
        open_wallets(user)
        return user


class LoginSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        attrs["email"] = attrs.get("email", "").lower()
        data = super().validate(attrs)
        data["user"] = UserSerializer(self.user).data
        return data


class SetPinSerializer(serializers.Serializer):
    password = serializers.CharField(write_only=True)
    pin = serializers.CharField(write_only=True)


class ChangePinSerializer(serializers.Serializer):
    current_pin = serializers.CharField(write_only=True)
    new_pin = serializers.CharField(write_only=True)


class Tier2Serializer(serializers.Serializer):
    bvn = serializers.RegexField(r"^\d{11}$", error_messages={"invalid": "BVN must be 11 digits."})
    date_of_birth = serializers.DateField()

    def validate_date_of_birth(self, v):
        today = date.today()
        age = today.year - v.year - ((today.month, today.day) < (v.month, v.day))
        if age < 18:
            raise serializers.ValidationError("You must be at least 18.")
        if age > 120:
            raise serializers.ValidationError("Enter a real date of birth.")
        return v


class Tier3Serializer(serializers.Serializer):
    nin = serializers.RegexField(r"^\d{11}$", error_messages={"invalid": "NIN must be 11 digits."})
    address = serializers.CharField(min_length=10, max_length=255)


class KYCSerializer(serializers.ModelSerializer):
    class Meta:
        model = KYCProfile
        fields = ["date_of_birth", "bvn_last4", "nin_last4", "address", "tier2_verified_at", "tier3_verified_at"]
