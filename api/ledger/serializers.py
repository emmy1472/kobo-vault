from .models import JournalEntry, Posting


def counterparty(entry: JournalEntry, amount) -> str:
    m = entry.metadata or {}
    if entry.kind == JournalEntry.TRANSFER:
        side = m.get("to") if amount < 0 else m.get("from")
        return (side or {}).get("name", "")
    if entry.kind == JournalEntry.WITHDRAWAL:
        bank = m.get("bank") or {}
        return f"{bank.get('account_name', '')} · {bank.get('name', '')}".strip(" ·")
    if entry.kind == JournalEntry.DEPOSIT:
        return "Demo funds" if m.get("method") == "demo" else "Card · Paystack"
    if entry.kind in (JournalEntry.BUY, JournalEntry.SELL):
        return "Kobo Vault crypto desk"
    return ""


def activity_item(p: Posting) -> dict:
    asset = p.account.asset
    e = p.entry
    return {
        "id": p.pk,
        "entry_id": str(e.id),
        "reference": e.reference,
        "kind": e.kind,
        "asset": asset.code,
        "amount": asset.fmt(p.amount),
        "balance_after": asset.fmt(p.balance_after),
        "description": e.description,
        "counterparty": counterparty(e, p.amount),
        "created_at": p.created_at,
    }


def receipt(entry: JournalEntry, viewer) -> dict:
    """What one customer may see of an entry: their own postings plus the entry's public details."""
    mine = [p for p in entry.postings.select_related("account__asset").all() if p.account.owner_id == viewer.pk]
    meta = dict(entry.metadata or {})
    meta.pop("deposit_reference", None)
    return {
        "id": str(entry.id),
        "reference": entry.reference,
        "kind": entry.kind,
        "description": entry.description,
        "created_at": entry.created_at,
        "metadata": meta,
        "lines": [
            {
                "asset": p.account.asset_id,
                "amount": p.account.asset.fmt(p.amount),
                "balance_after": p.account.asset.fmt(p.balance_after),
                "counterparty": counterparty(entry, p.amount),
            }
            for p in mine
        ],
    }
