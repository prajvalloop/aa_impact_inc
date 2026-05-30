# Running the Server & Architecture Guide

---

## System Architecture

```
                        ┌─────────────────────────────────────────┐
                        │           Aurora ESG System              │
                        │                                          │
  Client (curl/Postman) │                                          │
  ──────────────────►   │   Express Server (port 3000)             │
                        │        │                                 │
                        │        ▼                                 │
                        │   tRPC Router                            │
                        │   ├── primer.submitData  (POST)          │
                        │   ├── primer.getScore    (GET)           │
                        │   ├── primer.listScores  (GET)           │
                        │   └── primer.getAgentTrace (GET)         │
                        │        │                                 │
                        │        ▼                                 │
                        │   LangGraph Workflow                     │
                        │   ┌─────────────────────────────────┐   │
                        │   │  validate                        │   │
                        │   │     │                            │   │
                        │   │     ├──► p001_agent (CO2)        │   │
                        │   │     ├──► p002_agent (Board)      │   │  runs in
                        │   │     └──► p003_agent (Supply)  ◄──┼───┼  parallel
                        │   │              │                   │   │
                        │   │              ▼                   │   │
                        │   │           persist                │   │
                        │   └─────────────────────────────────┘   │
                        │        │                                 │
                        │        ▼                                 │
                        │   PostgreSQL Database                    │
                        │   ├── companies                          │
                        │   ├── primers                            │
                        │   ├── primer_data                        │
                        │   ├── scores                             │
                        │   ├── agent_traces                       │
                        │   └── evaluation_jobs                    │
                        └─────────────────────────────────────────┘
```

---

## What Each Layer Does

**Express Server** — receives HTTP requests, passes them to tRPC

**tRPC Router** — validates input with Zod schemas, calls the right handler

**LangGraph Workflow** — orchestrates the ESG evaluation:
- `validate` node checks all input data first
- `p001_agent`, `p002_agent`, `p003_agent` run **in parallel** (fan-out)
- `persist` node saves all scores to DB once all agents finish (fan-in)

**PostgreSQL** — stores everything: companies, scores, agent traces, raw inputs

---

## How to Run

### Prerequisites

- Node.js 20+
- PostgreSQL 14+ running locally

### Step 1 — Install dependencies

```bash
cd aurora-esg-eval
npm install
```

### Step 2 — Set up environment variables

```bash
cp .env.example .env
```

Open `.env` and fill in:

```env
DATABASE_URL=postgresql://postgres:password@localhost:5432/aurora_esg
ANTHROPIC_API_KEY=sk-ant-...        # optional — mock works without it
USE_MOCK_LLM=true                   # set false to use real Claude API
PORT=3000
```

### Step 3 — Create the database

First create the database in PostgreSQL:
```bash
psql -U postgres -c "CREATE DATABASE aurora_esg;"
```

Then generate and run the migrations (this creates all the tables):
```bash
# Generate migration files from the Drizzle schema
npm run db:generate

# Apply migrations to the database
npm run db:migrate
```

### Step 4 — Start the server

```bash
# Development (auto-restarts on file changes)
npm run dev

# Production build
npm run build
npm start
```

You should see:
```
🌿 Aurora ESG API running on http://localhost:3000
   POST http://localhost:3000/trpc/primer.submitData
   GET  http://localhost:3000/trpc/primer.getScore
   GET  http://localhost:3000/trpc/primer.listScores
   GET  http://localhost:3000/trpc/primer.getAgentTrace
   GET  http://localhost:3000/health
```

### Step 5 — Verify it's running

```bash
curl http://localhost:3000/health
# { "status": "ok", "service": "aurora-esg-eval", "version": "1.0.0" }
```

---

## Running the Full Aurora Evaluation (CLI)

This runs all 3 primers end-to-end without needing to hit the API:

```bash
USE_MOCK_LLM=true npm run evaluate
```

Output:
```
ESG Evaluation: AUR-2024 (2024)
Primers: P-001, P-002, P-003

[Node: validate]   ✓ P-001 ✓ P-002 ✓ P-003
[Node: p001_agent] score=58.1/100
[Node: p002_agent] score=53.4/100
[Node: p003_agent] score=43.8/100 (mock LLM)
[Node: persist]    saved to DB

Overall ESG score: 51.8/100
  E (Environmental): 58.1
  S (Social):        43.8
  G (Governance):    53.4
```

---

## Running Tests

```bash
# Run all tests
npm test


```

Test files:
- `tests/scoring.test.ts` — scoring math for P-001, P-002, P-003
- `tests/agents.test.ts` — individual agent nodes + parallel execution
- `tests/api.test.ts` — Zod schema validation

---

## API Quick Reference

### Submit data (POST)

```bash
curl -X POST http://localhost:3000/trpc/primer.submitData \
  -H "Content-Type: application/json" \
  -d '{
    "company_name": "Aurora Energy",
    "data": [
      {
        "primer_code": "P-001",
        "company_id": "AUR-2024",
        "reporting_year": 2024,
        "scope_1_co2_tonnes": 124500,
        "revenue_usd_millions": 2840,
        "methodology": "GHG Protocol Corporate Standard",
        "assurance_level": "limited",
        "industry_group": "oil_gas_integrated"
      },
      {
        "primer_code": "P-002",
        "company_id": "AUR-2024",
        "reporting_year": 2024,
        "board_size": 11,
        "female_directors": 3,
        "independent_directors": 8,
        "diversity_policy_documented": true,
        "industry_group": "oil_gas_integrated"
      },
      {
        "primer_code": "P-003",
        "company_id": "AUR-2024",
        "reporting_year": 2024,
        "supplier_count": 147,
        "audited_suppliers": 23,
        "suppliers_with_code_of_conduct": 89,
        "documented_human_rights_policy": true,
        "grievance_mechanism_exists": false,
        "incident_count_12mo": 2,
        "industry_group": "oil_gas_integrated"
      }
    ]
  }'
```

### Get one score (GET)

```bash
curl -G http://localhost:3000/trpc/primer.getScore \
  --data-urlencode 'input={"companyId":"AUR-2024","primerCode":"P-001","year":2024}'
```

### List all scores (GET)

```bash
curl -G http://localhost:3000/trpc/primer.listScores \
  --data-urlencode 'input={"companyId":"AUR-2024","year":2024}'
```

### Get agent trace (GET)

```bash
curl -G http://localhost:3000/trpc/primer.getAgentTrace \
  --data-urlencode 'input={"traceId":"your-uuid-here"}'
```

---

## Project Structure

```
aurora-esg-eval/
├── src/
│   ├── agents/
│   │   ├── graph.ts          # LangGraph workflow (parallel fan-out/fan-in)
│   │   ├── scoring.ts        # Scoring formulas for P-001, P-002, P-003
│   │   └── nodes/
│   │       ├── validation.ts # Validates all primer inputs
│   │       ├── p001.ts       # CO2 emissions agent
│   │       ├── p002.ts       # Board diversity agent
│   │       ├── p003.ts       # Supply chain agent (calls Claude LLM)
│   │       └── persistence.ts# Saves scores to DB
│   ├── api/
│   │   ├── routers/primer.ts # All 4 tRPC routes
│   │   ├── schemas/index.ts  # Zod input/output schemas
│   │   └── context.ts        # DB connection injected into routes
│   ├── db/
│   │   ├── schema.ts         # Drizzle table definitions
│   │   ├── migrations/       # SQL migration files
│   │   └── index.ts          # DB connection + seed
│   ├── types/index.ts        # Shared TypeScript types
│   └── server.ts             # Express entry point
├── tests/
│   ├── scoring.test.ts       # Unit tests — scoring math
│   ├── agents.test.ts        # Unit tests — agent nodes + parallel
│   └── api.test.ts           # Unit tests — Zod schemas
├── scripts/
│   └── run-evaluation.ts     # CLI end-to-end evaluator
└── docs/
    ├── infrastructure.md     # Deployment & future plans
    └── running-the-server.md # This file
```
