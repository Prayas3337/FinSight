# FinSight architecture and API

## Runtime boundaries

- `frontend/` is the Next.js browser client. It only requests JSON from FastAPI.
- `backend/` validates uploads and requests, persists records using SQLAlchemy, computes descriptive analytics, and serves ML inference.
- `ml/` contains offline training/evaluation programs. Training is never performed inside an HTTP request.
- SQLite is the local MVP store. The current schema models one local workspace; authentication and multi-user isolation are not implemented.

The backend creates its tables at startup for this initial MVP. A migration system should replace this before schema changes are deployed to real users.

## Data model

`transactions` stores date, normalized description, positive decimal amount, explicit `income`/`expense` type, optional category, category source, model confidence, batch reference, deduplication hash, and creation time. Category source is `model`, `rule`, `manual`, or `unassigned`. The uniqueness key hashes normalized date, description, amount, and type.

`import_batches` stores the source filename and accepted/rejected/duplicate counts. Invalid rows are returned with CSV row numbers; valid rows in the same file are still committed.

`budgets` stores a monthly limit per category. Budgets and imported transactions are currently scoped to the single local workspace.

## API (prefix `/api/v1`)

| Method | Route | Purpose |
|---|---|---|
| POST | `/transactions/import` | Upload UTF-8 CSV; returns counts and row errors |
| GET | `/transactions` | Search, filter by category/type/date, and paginate |
| PATCH | `/transactions/{id}/category` | Correct category manually or clear it |
| POST | `/transactions/auto-categorize` | Categorize existing uncategorized rows with the model, then conservative local phrase matches |
| DELETE | `/transactions` | Remove all transactions and CSV import records; preserves budgets |
| GET | `/analytics/overview` | Income, expenditure, net savings, savings rate |
| GET | `/analytics/monthly` | Monthly income and expense series |
| GET | `/analytics/categories?month=YYYY-MM` | Category expense totals; optional month filter |
| GET / PUT | `/budgets`, `/budgets/{category}` | Read or set category monthly limits |
| GET | `/insights` | Highest recorded spending category, monthly change, budget overspend |
| POST | `/ml/classify` | Classify up to 100 descriptions or request review |
| GET | `/ml/forecast` | Offline-trained next-month expense baseline |
| GET | `/ml/anomalies` | Isolation Forest scores for expenses; review only |
| GET | `/health` | Liveness response |

## Amount and date handling

CSV `Amount` is parsed as a decimal magnitude and stored positive. `Type` controls its direction; a negative amount does not override `Type`. ISO dates are preferred. `DD/MM/YYYY` is accepted when the day/month order is unambiguous; ambiguous slash dates are rejected with a row error. Duplicate rows are skipped and counted.

The API returns monetary values as entered but does not store or convert currency codes. The dashboard displays formatted numbers without a currency symbol; users must keep to one currency within an imported workspace until explicit currency handling is added.

## Local run

Backend: follow the instructions in the root README. Frontend: from `frontend/`, run `npm install` then `npm run dev`. Configure `NEXT_PUBLIC_API_URL` if the API is not on `http://localhost:8000/api/v1`.

## Deployment

Deploy `frontend/` as the Vercel project root and set `NEXT_PUBLIC_API_URL` to the public API prefix. Deploy `backend/` as a Render Python web service. Set `FINSIGHT_DATABASE_URL` to a path on a mounted persistent disk, `FINSIGHT_FRONTEND_ORIGINS` to the deployed frontend origin, and `FINSIGHT_ARTIFACT_DIR` to the deployed model-artifact directory. SQLite on ephemeral container storage loses data on redeploy. A persistent disk is needed for the SQLite MVP; production multi-instance use should move to managed PostgreSQL.
