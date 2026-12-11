from django.conf import settings
from django.db import models

from ledger.models import AMOUNT, JournalEntry


class Deposit(models.Model):
    """A card/bank deposit. Paystack deposits wait as 'pending' until Paystack confirms them
    (webhook or verify call); only then is the ledger credited, exactly once."""

    PAYSTACK, DEMO = "paystack", "demo"
    PENDING, SUCCESS, FAILED = "pending", "success", "failed"

    reference = models.CharField(max_length=40, unique=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="deposits")
    amount = models.DecimalField(**AMOUNT)
    method = models.CharField(max_length=10, choices=[(PAYSTACK, "Paystack (test mode)"), (DEMO, "Demo funds")])
    status = models.CharField(max_length=10, default=PENDING, choices=[(PENDING, "Pending"), (SUCCESS, "Success"), (FAILED, "Failed")])
    entry = models.OneToOneField(JournalEntry, null=True, blank=True, on_delete=models.PROTECT, related_name="deposit")
    authorization_url = models.URLField(blank=True)
    failure_reason = models.CharField(max_length=200, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.reference} {self.status}"
