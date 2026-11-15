from pathlib import Path
from sqlalchemy.engine import make_url

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import settings


database_url = settings.database_url
if database_url.startswith("sqlite"):
    parsed_url = make_url(database_url)
    if parsed_url.database and parsed_url.database != ":memory:" and not Path(parsed_url.database).is_absolute():
        backend_root = Path(__file__).resolve().parents[2]
        database_url = parsed_url.set(database=str((backend_root / parsed_url.database).resolve())).render_as_string(hide_password=False)
        Path(parsed_url.database).parent.mkdir(parents=True, exist_ok=True)

connect_args = {"check_same_thread": False} if database_url.startswith("sqlite") else {}
if database_url.startswith("sqlite") and make_url(database_url).database != ":memory:":
    Path(make_url(database_url).database).parent.mkdir(parents=True, exist_ok=True)

engine = create_engine(database_url, connect_args=connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
