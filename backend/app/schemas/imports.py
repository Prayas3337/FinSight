from pydantic import BaseModel


class RowError(BaseModel):
    row: int
    reason: str


class ImportResult(BaseModel):
    batch_id: int
    filename: str
    total_rows: int
    accepted_rows: int
    rejected_rows: int
    duplicate_rows: int
    errors: list[RowError]
