-- Migration: 0000_initial
-- Aurora ESG Evaluation System — Initial Schema

-- Enums
CREATE TYPE category AS ENUM ('E', 'S', 'G');
CREATE TYPE data_type AS ENUM ('quantitative', 'qualitative', 'hybrid');
CREATE TYPE job_status AS ENUM ('queued', 'processing', 'completed', 'failed');

-- Companies
CREATE TABLE IF NOT EXISTS companies (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  ticker      TEXT NOT NULL UNIQUE,
  industry_group TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Primers
CREATE TABLE IF NOT EXISTS primers (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code             TEXT NOT NULL UNIQUE,
  name             TEXT NOT NULL,
  category         category NOT NULL,
  data_type        data_type NOT NULL,
  validation_rules JSONB NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Agent Traces
CREATE TABLE IF NOT EXISTS agent_traces (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_name            TEXT NOT NULL,
  input_snapshot        JSONB NOT NULL,
  output_snapshot       JSONB NOT NULL,
  execution_duration_ms INTEGER NOT NULL,
  llm_model_used        TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Primer Data
CREATE TABLE IF NOT EXISTS primer_data (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  primer_id         UUID NOT NULL REFERENCES primers(id) ON DELETE CASCADE,
  reporting_year    INTEGER NOT NULL,
  raw_value         JSONB NOT NULL,
  normalized_value  JSONB,
  confidence_score  REAL,
  agent_trace_id    UUID REFERENCES agent_traces(id) ON DELETE SET NULL,
  data_source       TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT primer_data_unique UNIQUE (company_id, primer_id, reporting_year)
);

CREATE INDEX IF NOT EXISTS primer_data_company_id_idx ON primer_data(company_id);
CREATE INDEX IF NOT EXISTS primer_data_primer_id_idx  ON primer_data(primer_id);
CREATE INDEX IF NOT EXISTS primer_data_year_idx       ON primer_data(reporting_year);

-- Scores
CREATE TABLE IF NOT EXISTS scores (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id           UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  primer_id            UUID NOT NULL REFERENCES primers(id) ON DELETE CASCADE,
  primer_data_id       UUID REFERENCES primer_data(id) ON DELETE SET NULL,
  reporting_year       INTEGER NOT NULL,
  score_value          REAL NOT NULL,
  percentile_rank      REAL,
  methodology_version  TEXT NOT NULL DEFAULT '1.0.0',
  computed_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  metadata             JSONB,
  CONSTRAINT scores_unique UNIQUE (company_id, primer_id, reporting_year)
);

CREATE INDEX IF NOT EXISTS scores_company_id_idx ON scores(company_id);
CREATE INDEX IF NOT EXISTS scores_primer_id_idx  ON scores(primer_id);
CREATE INDEX IF NOT EXISTS scores_year_idx       ON scores(reporting_year);

-- Evaluation Jobs
CREATE TABLE IF NOT EXISTS evaluation_jobs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  primer_code    TEXT NOT NULL,
  reporting_year INTEGER NOT NULL,
  status         job_status NOT NULL DEFAULT 'queued',
  raw_input      JSONB NOT NULL,
  error_message  TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at   TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS jobs_company_id_idx ON evaluation_jobs(company_id);
CREATE INDEX IF NOT EXISTS jobs_status_idx     ON evaluation_jobs(status);

-- Seed the three canonical primers
INSERT INTO primers (code, name, category, data_type, validation_rules) VALUES
  ('P-001', 'Scope 1 CO2 Emissions', 'E', 'quantitative', '{"required_fields":["scope_1_co2_tonnes","revenue_usd_millions","methodology","industry_group"],"numeric_ranges":{"scope_1_co2_tonnes":{"min":0,"max":100000000},"revenue_usd_millions":{"min":0.01}},"constraints":["scope_1_co2_tonnes must be a positive number"]}'),
  ('P-002', 'Board Gender Diversity', 'G', 'quantitative', '{"required_fields":["board_size","female_directors","industry_group"],"numeric_ranges":{"board_size":{"min":3,"max":25},"female_directors":{"min":0}},"constraints":["female_directors must be <= board_size","board_size must be between 3 and 25"]}'),
  ('P-003', 'Supply Chain Labor Risk', 'S', 'hybrid', '{"required_fields":["supplier_count","audited_suppliers","suppliers_with_code_of_conduct","documented_human_rights_policy","grievance_mechanism_exists","incident_count_12mo","industry_group"],"numeric_ranges":{"supplier_count":{"min":0},"audited_suppliers":{"min":0},"suppliers_with_code_of_conduct":{"min":0},"incident_count_12mo":{"min":0}},"constraints":["audited_suppliers must be <= supplier_count","suppliers_with_code_of_conduct must be <= supplier_count"]}')
ON CONFLICT (code) DO NOTHING;
