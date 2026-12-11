from django.contrib import admin

from .models import Account, Asset, JournalEntry, Posting


class ReadOnly(admin.ModelAdmin):
    """The ledger is append-only: nothing is edited or deleted through the admin."""

    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class PostingInline(admin.TabularInline):
    model = Posting
    extra = 0
    can_delete = False
    readonly_fields = ["account", "amount", "balance_after", "created_at"]

    def has_add_permission(self, request, obj=None):
        return False


admin.site.register(Asset)


@admin.register(Account)
class AccountAdmin(ReadOnly):
    list_display = ["__str__", "kind", "number", "balance", "allow_negative"]
    list_filter = ["kind", "asset"]
    search_fields = ["number", "owner__email", "code"]


@admin.register(JournalEntry)
class EntryAdmin(ReadOnly):
    list_display = ["reference", "kind", "description", "initiated_by", "created_at"]
    list_filter = ["kind"]
    inlines = [PostingInline]
