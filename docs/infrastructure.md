# Infrastructure & Deployment

## How the System is Deployed

```
                        ┌─────────────────────────────────┐
                        │           Cloud (AWS)            │
                        │                                  │
  User / Client         │   ┌──────────┐   ┌───────────┐  │
  ──────────────────►   │   │  API     │──►│ PostgreSQL│  │
  POST /submitData       │   │  Server  │   │    DB     │  │
  GET  /getScore         │   └────┬─────┘   └───────────┘  │
                        │        │                         │
                        │   ┌────▼─────┐   ┌───────────┐  │
                        │   │  Queue   │──►│  Worker   │  │
                        │   │  (jobs)  │   │ (scoring) │  │
                        │   └──────────┘   └───────────┘  │
                        └─────────────────────────────────┘
```

---

## 1. Running with Docker

The `Dockerfile` uses a two-stage build:

- **Stage 1** — installs all dependencies, compiles TypeScript → `dist/`
- **Stage 2** — copies only the compiled code + production dependencies into a small Alpine image

This keeps the final image small and clean (no TypeScript compiler, no dev tools).

```bash
# Build and start everything (API + PostgreSQL)
docker compose up --build

# Run in background
docker compose up -d

# Stop everything
docker compose down
```

The `docker-compose.yml` starts two containers:
- `db` — PostgreSQL, auto-creates tables from the migration SQL file
- `app` — Node.js API server, waits for DB to be healthy before starting

---

## 2. Database

### What we use
- **PostgreSQL** — stores companies, scores, agent traces, evaluation jobs
- **Drizzle ORM** — TypeScript schema-as-code, migrations tracked in `src/db/migrations/`

### Connection pooling
- The app uses `postgres-js` with `max: 10` connections per server instance
- In production, put **PgBouncer** in front of Postgres to handle many concurrent connections without overwhelming the DB

### Running migrations
```bash
# Apply migration manually
psql $DATABASE_URL -f src/db/migrations/0000_initial.sql

# Or via drizzle-kit
npm run db:migrate
```

### Backup
- Enable **automated daily backups** in RDS (AWS managed Postgres)
- Keep 7-day retention for point-in-time recovery

---

## 3. API Keys (Anthropic)

### Local development
Store in `.env` file — never commit this file:
```
ANTHROPIC_API_KEY=sk-ant-...
USE_MOCK_LLM=false
```

### Production
Store in **AWS Secrets Manager**:
- Create a secret named `aurora-esg/anthropic-api-key`
- The app server reads it on startup via environment variable injection
- Rotate keys every 90 days
- Only the app server has permission to read this secret

---

## 4. Handling Many Evaluations at Once

### Current setup (prototype)
When you call `POST /submitData`, the evaluation runs immediately and the API waits for it to finish before responding. This is fine for low volume.

### Problem at scale
If 100 users submit at the same time, the API is blocked waiting for 100 LangGraph runs — it will slow down and eventually time out.

### Solution: Job Queue

```
POST /submitData
    │
    ├── Save job to DB (status: queued)
    ├── Push job ID to queue
    └── Return job_id immediately  ← client doesn't wait

Queue
    └── Worker picks up job
            └── Runs LangGraph evaluation
                    └── Saves score to DB (status: completed)

GET /getJobStatus?jobId=...
    └── Client polls until status = "completed"
    └── Then calls GET /listScores to get results
```

**Tools to use:**
- **AWS SQS** — managed queue, never loses jobs, handles thousands per second
- **Worker** — a separate Node.js process that pulls from the queue and runs `runEsgEvaluation()`
- **Auto-scaling** — when queue has many jobs, automatically spin up more workers

### P-003 LLM bottleneck
P-003 calls the Anthropic API which takes ~1 second. At high volume:
- Cache LLM responses for identical inputs (Redis, 24h TTL) — same company data won't hit the API twice
- Add a rate limiter so workers don't exceed Anthropic's rate limits

---

## 5. Monitoring & Alerts

### Logs
All logs are structured JSON so they're easy to search in CloudWatch or Datadog:
```json
{
  "level": "info",
  "time": "2024-01-15T10:30:00Z",
  "agent": "P-003",
  "company_id": "AUR-2024",
  "duration_ms": 842,
  "score": 43.8,
  "llm_model": "claude-haiku-4-5-20251001"
}
```

### Key metrics to track
| Metric | What it tells you |
|--------|-------------------|
| Evaluation duration (ms) | How long each primer takes |
| LLM API latency | Is Anthropic slow today? |
| Queue depth | Are workers keeping up? |
| Validation failure rate | Are clients sending bad data? |
| DB connection count | Is the pool being exhausted? |

### Alerts to set up
- Evaluation takes > 30 seconds → something is wrong
- LLM API errors > 5% → fall back to mock LLM automatically
- Queue has > 500 pending jobs → spin up more workers
- DB connections maxed out → increase pool size or add PgBouncer

---

## 6. Future Plans

### Short term (next sprint)
- **Job status polling endpoint** — `GET /trpc/primer.getJobStatus?jobId=...` so clients can track async evaluations
- **Redis caching** — cache score reads and LLM responses to reduce DB and API load
- **Rate limiting** — protect the API from being hammered (e.g. 100 requests/min per IP)

### Medium term
- **More primers** — the system is built to handle 2,400+ primers; adding a new one means adding a node file, a scoring function, and a Zod schema — everything else (graph, persistence, API) works automatically
- **Benchmark table** — right now peer averages (e.g. 52.3 tCO2/$M for oil & gas) are hardcoded constants; move them to a DB table so they can be updated without a code deploy
- **Multi-year trend analysis** — `GET /trpc/primer.getTrend?companyId=AUR&primerCode=P-001` returning scores across years

### Long term
- **OpenAPI / Swagger docs** — auto-generate from tRPC router so external teams can integrate without reading source code
- **Parallel primer batches** — today P-001/P-002/P-003 run in parallel; with 2,400 primers, group them into batches of 10 and run batches in parallel
- **Anomaly detection** — flag when a company's score changes dramatically year-over-year (could indicate data error or real ESG event)
- **Frontend dashboard** — Next.js app consuming the tRPC API to show score cards, trend charts, and peer comparisons per company
