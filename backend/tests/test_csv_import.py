import unittest
from datetime import date
from decimal import Decimal
from unittest.mock import patch

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.db.base import Base
from app.models import Transaction
from app.services.csv_import import import_csv, make_dedupe_key, parse_amount, parse_date
from app.services.category_fallback import fallback_category


class CsvParsingTests(unittest.TestCase):
    def test_amount_is_magnitude_and_two_decimal_places(self):
        self.assertEqual(parse_amount("-$1,234.567"), Decimal("1234.57"))

    def test_iso_date(self):
        self.assertEqual(parse_date("2026-11-11"), date(2026, 11, 11))

    def test_ambiguous_slash_date_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "Ambiguous"):
            parse_date("03/04/2026")

    def test_duplicate_key_normalizes_description(self):
        d = date(2026, 1, 1)
        self.assertEqual(make_dedupe_key(d, " Coffee  Shop ", Decimal("3.00"), "expense"),
                         make_dedupe_key(d, "coffee shop", Decimal("3.00"), "expense"))

    def test_known_expense_text_gets_conservative_fallback(self):
        self.assertEqual(fallback_category("Campus cafe lunch", "expense"), "Food & Dining")
        self.assertEqual(fallback_category("Unknown merchant", "expense"), None)

    def test_import_reports_invalid_rows_and_skips_duplicates(self):
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        content = ("Date,Description,Amount,Type\n"
                   "2026-01-01,Coffee,-3.50,expense\n"
                   "2026-01-01, Coffee ,3.50,expense\n"
                   "not-a-date,Broken,4.00,expense\n").encode()
        with Session(engine) as db, patch("app.services.csv_import.classify", return_value={
            "status": "model_unavailable", "category": None, "confidence": None
        }):
            result = import_csv(db, "sample.csv", content)
            self.assertEqual((result["accepted_rows"], result["duplicate_rows"], result["rejected_rows"]), (1, 1, 1))
            transaction = db.scalar(select(Transaction))
            self.assertEqual(transaction.amount, Decimal("3.50"))
            self.assertEqual(transaction.category, "Food & Dining")
            self.assertEqual(transaction.category_source, "rule")


if __name__ == "__main__":
    unittest.main()
