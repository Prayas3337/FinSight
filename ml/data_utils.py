"""Shared strict parsers for offline training inputs."""
from datetime import date, datetime


def parse_training_date(value):
    raw = str(value).strip()
    try:
        return date.fromisoformat(raw)
    except ValueError:
        pass
    if "/" in raw:
        parts = raw.split("/")
        if len(parts) == 3:
            day, month = int(parts[0]), int(parts[1])
            if day <= 12 and month <= 12:
                raise ValueError(f"Ambiguous slash date {raw!r}; use YYYY-MM-DD")
            return datetime.strptime(raw, "%d/%m/%Y").date()
    raise ValueError(f"Invalid date {raw!r}; use YYYY-MM-DD or unambiguous DD/MM/YYYY")
