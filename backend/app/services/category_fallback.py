"""Conservative, transparent phrase matching used when no ML model is installed.

This is a demo-quality fallback, not an AI prediction. Unknown expense text is
left uncategorized rather than being assigned a guess.
"""
import re


_RULES = (
    ("Food & Dining", (r"\bcafe\b", r"\bcaf[eé]\b", r"\bcoffee\b", r"\brestaurant\b",
                       r"\blunch\b", r"\bbreakfast\b", r"\bdinner\b", r"\bfood delivery\b",
                       r"\bgrocery\b", r"\bgroceries\b", r"\bsupermarket\b")),
    ("Transport", (r"\bmetro\b", r"\bbus\b", r"\btrain\b", r"\btaxi\b", r"\bcab\b",
                    r"\buber\b", r"\blyft\b", r"\bfuel\b", r"\bpetrol\b", r"\bdiesel\b",
                    r"\bparking\b", r"\btransit\b", r"\btransport\b")),
    ("Healthcare", (r"\bpharmacy\b", r"\bmedicine\b", r"\bmedical\b", r"\bclinic\b",
                     r"\bhospital\b", r"\bdoctor\b", r"\bhealthcare\b", r"\bdental\b")),
    ("Education", (r"\btextbooks?\b", r"\bnotes\b", r"\bonline course\b", r"\bcourse fee\b",
                    r"\btuition\b", r"\bschool fee\b", r"\bcollege fee\b", r"\bcertification\b")),
    ("Entertainment", (r"\bmovie\b", r"\bcinema\b", r"\btheater\b", r"\bconcert\b",
                        r"\bstreaming\b", r"\bgame subscription\b")),
    ("Bills & Utilities", (r"\bphone bill\b", r"\bmobile\b", r"\belectricity\b", r"\butility bill\b",
                            r"\binternet bill\b", r"\bbroadband\b", r"\bwater bill\b", r"\bgas bill\b",
                            r"\bpower bill\b", r"\bphone recharge\b")),
    ("Shopping", (r"\bshopping\b", r"\bretail\b", r"\bclothing\b", r"\bapparel\b",
                   r"\belectronics\b", r"\bamazon\b", r"\bflipkart\b")),
)


def fallback_category(description: str, transaction_type: str) -> str | None:
    if transaction_type == "income":
        return "Others"
    normalized = " ".join(description.casefold().split())
    for category, patterns in _RULES:
        if any(re.search(pattern, normalized) for pattern in patterns):
            return category
    return None
