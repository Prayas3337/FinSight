# FinSight

FinSight is a local-first personal finance analytics MVP. The repository keeps the Next.js client, FastAPI service, and offline ML work in separate folders.

## Current status

The first MVP implementation pass includes the dashboard, transaction import/search/manual category correction, analytics, budgets, insight rules, and offline ML training/inference boundaries. No datasets or model metrics are bundled. When no classifier artifact is installed, the importer applies conservative phrase matches to recognizable transactions and leaves unknown expenses unassigned.

## Planned structure

```text
frontend/    Next.js + TypeScript + Tailwind dashboard
backend/     FastAPI + SQLAlchemy + SQLite API
ml/          Offline training, evaluation, and saved artifacts
data/        Local source/processed data (private data is not committed)
docs/        Architecture, API, and data decisions
```

## Backend setup

Use Python 3.11 or later. From `backend/`:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload
```

The service uses SQLite at `backend/data/finsight.db` by default. Set `FINSIGHT_DATABASE_URL` to override it. Interactive API documentation is at `/docs`; liveness is at `/health`.

To install development/test dependencies, use `pip install -r requirements-dev.txt` in `backend/`. Run the transaction parsing and import tests with `python -m unittest discover -s tests` from `backend/`.

## Frontend setup

Use Node.js 20 or later. From `frontend/`:

```powershell
npm install
npm run dev
```

The dashboard calls `http://localhost:8000/api/v1` by default. Set `NEXT_PUBLIC_API_URL` in `frontend/.env.local` to change it.

## CSV contract

The import endpoint accepts UTF-8 CSV with `Date`, `Description`, `Amount`, and `Type` headers. `Type` must be `income` or `expense` (case-insensitive). Amount is parsed as a decimal and stored as a non-negative magnitude; the explicit Type field determines whether it is income or expense. Dates accept ISO `YYYY-MM-DD` and common day-first/month-first slash formats when unambiguous. Invalid rows are reported with their source row number. Exact normalized date/description/amount/type duplicates are skipped, both within the file and against stored rows.

The importer uses a trained classifier when its artifact is installed. Without one, it applies conservative local phrase matches and leaves unfamiliar expense text unassigned. Amounts are displayed without a currency symbol because the CSV contract does not include a currency field.

## ML training

Training scripts require real CSV inputs and never generate example data. See [`docs/ml-training.md`](docs/ml-training.md) for input schemas, licensed dataset requirements, evaluation splits, and commands. Without artifacts, ML endpoints clearly report that the model is unavailable or history is insufficient.

## Architecture and deployment

See [`docs/architecture.md`](docs/architecture.md) for database and API details, date/currency semantics, and Render/Vercel configuration.

## Data and privacy

The SQLite database, uploaded financial data, model artifacts, and local datasets are excluded from version control. Do not place private transaction exports in `data/raw` in a shared repository.
