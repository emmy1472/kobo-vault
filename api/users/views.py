from django.conf import settings
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView

from ledger.limits import limits_for, spent_today

from . import pin as pins
from .models import KYCProfile, identity_hash
from .serializers import (
    ChangePinSerializer, KYCSerializer, LoginSerializer, RegisterSerializer, SetPinSerializer,
    Tier2Serializer, Tier3Serializer, UserSerializer,
)


class RegisterView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    @extend_schema(tags=["auth"], request=RegisterSerializer, summary="Create an account (opens NGN + crypto wallets)", responses=OpenApiTypes.OBJECT)
    def post(self, request):
        s = RegisterSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        user = s.save()
        refresh = RefreshToken.for_user(user)
        return Response({"access": str(refresh.access_token), "refresh": str(refresh), "user": UserSerializer(user).data},
                        status=status.HTTP_201_CREATED)


@extend_schema(tags=["auth"], summary="Log in with email + password (JWT)")
class LoginView(TokenObtainPairView):
    serializer_class = LoginSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"


@extend_schema(tags=["auth"])
class MeView(generics.RetrieveUpdateAPIView):
    serializer_class = UserSerializer

    def get_object(self):
        return self.request.user


class SetPinView(APIView):
    """First-time PIN (or reset) - proven with the account password."""
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "pin"

    @extend_schema(tags=["security"], request=SetPinSerializer, summary="Set the 4-digit transaction PIN (proved with password)", responses=UserSerializer)
    def post(self, request):
        s = SetPinSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        if not request.user.check_password(s.validated_data["password"]):
            raise ValidationError({"password": "Password is incorrect."})
        pins.set_pin(request.user, s.validated_data["pin"])
        return Response(UserSerializer(request.user).data)


class ChangePinView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "pin"

    @extend_schema(tags=["security"], request=ChangePinSerializer, summary="Change the transaction PIN", responses=OpenApiTypes.OBJECT)
    def post(self, request):
        s = ChangePinSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        pins.verify_pin(request.user, s.validated_data["current_pin"])
        pins.set_pin(request.user, s.validated_data["new_pin"])
        return Response({"detail": "PIN changed."})


def kyc_status(user) -> dict:
    lim = limits_for(user)
    profile, _ = KYCProfile.objects.get_or_create(user=user)
    used = spent_today(user)
    return {
        "tier": user.kyc_tier,
        "profile": KYCSerializer(profile).data,
        "limits": {k: (str(v) if v is not None else None) for k, v in lim.items()},
        "spent_today": str(used),
        "remaining_today": str(max(lim["daily"] - used, 0)),
        "can_trade_crypto": user.kyc_tier >= settings.CRYPTO_MIN_TIER,
        "tiers": {str(t): {k: (str(v) if v is not None else None) for k, v in l.items()} for t, l in settings.KYC_LIMITS.items()},
        "simulated": True,
    }


class KYCView(APIView):
    @extend_schema(tags=["kyc"], summary="KYC tier, limits and today's usage", responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response(kyc_status(request.user))


class Tier2View(APIView):
    """Verify BVN + date of birth. Verification is simulated in this demo; in production this
    would call a BVN provider and compare the returned name and date of birth."""

    @extend_schema(tags=["kyc"], request=Tier2Serializer, summary="Verify BVN + date of birth (simulated) -> tier 2", responses=OpenApiTypes.OBJECT)
    def post(self, request):
        user = request.user
        if user.kyc_tier >= 2:
            raise ValidationError({"detail": "Your BVN is already verified."})
        s = Tier2Serializer(data=request.data)
        s.is_valid(raise_exception=True)
        bvn = s.validated_data["bvn"]
        digest = identity_hash(bvn)
        if KYCProfile.objects.filter(bvn_hash=digest).exclude(user=user).exists():
            raise ValidationError({"bvn": "This BVN is already linked to another account."})
        profile, _ = KYCProfile.objects.get_or_create(user=user)
        profile.bvn_hash, profile.bvn_last4 = digest, bvn[-4:]
        profile.date_of_birth = s.validated_data["date_of_birth"]
        profile.tier2_verified_at = timezone.now()
        profile.save()
        user.kyc_tier = 2
        user.save(update_fields=["kyc_tier"])
        return Response(kyc_status(user))


class Tier3View(APIView):
    @extend_schema(tags=["kyc"], request=Tier3Serializer, summary="Verify NIN + address (simulated) -> tier 3", responses=OpenApiTypes.OBJECT)
    def post(self, request):
        user = request.user
        if user.kyc_tier < 2:
            raise ValidationError({"detail": "Verify your BVN (tier 2) first."})
        if user.kyc_tier >= 3:
            raise ValidationError({"detail": "You're already on tier 3."})
        s = Tier3Serializer(data=request.data)
        s.is_valid(raise_exception=True)
        nin = s.validated_data["nin"]
        digest = identity_hash(nin)
        if KYCProfile.objects.filter(nin_hash=digest).exclude(user=user).exists():
            raise ValidationError({"nin": "This NIN is already linked to another account."})
        profile = user.kyc
        profile.nin_hash, profile.nin_last4 = digest, nin[-4:]
        profile.address = s.validated_data["address"]
        profile.tier3_verified_at = timezone.now()
        profile.save()
        user.kyc_tier = 3
        user.save(update_fields=["kyc_tier"])
        return Response(kyc_status(user))
