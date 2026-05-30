import {
  pgTable,
  text,
  integer,
  real,
  boolean,
  timestamp,
  jsonb,
  uuid,
  pgEnum,
  index,
  unique,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// ─── Enums ────────────────────────────────────────────────────────────────────

export const categoryEnum = pgEnum("category", ["E", "S", "G"]);
export const dataTypeEnum = pgEnum("data_type", [
  "quantitative",
  "qualitative",
  "hybrid",
]);
export const jobStatusEnum = pgEnum("job_status", [
  "queued",
  "processing",
  "completed",
  "failed",
]);

// ─── Companies ────────────────────────────────────────────────────────────────

export const companies = pgTable("companies", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  ticker: text("ticker").notNull().unique(),
  industryGroup: text("industry_group").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── Primers ──────────────────────────────────────────────────────────────────

export const primers = pgTable("primers", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(), // P-001, P-002, P-003
  name: text("name").notNull(),
  category: categoryEnum("category").notNull(),
  dataType: dataTypeEnum("data_type").notNull(),
  validationRules: jsonb("validation_rules").notNull().$type<ValidationRules>(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── Agent Traces ─────────────────────────────────────────────────────────────

export const agentTraces = pgTable("agent_traces", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentName: text("agent_name").notNull(),
  inputSnapshot: jsonb("input_snapshot").notNull(),
  outputSnapshot: jsonb("output_snapshot").notNull(),
  executionDurationMs: integer("execution_duration_ms").notNull(),
  llmModelUsed: text("llm_model_used"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── Primer Data ──────────────────────────────────────────────────────────────

export const primerData = pgTable(
  "primer_data",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    primerId: uuid("primer_id")
      .notNull()
      .references(() => primers.id, { onDelete: "cascade" }),
    reportingYear: integer("reporting_year").notNull(),
    rawValue: jsonb("raw_value").notNull(),
    normalizedValue: jsonb("normalized_value"),
    confidenceScore: real("confidence_score"), // 0.0 – 1.0
    agentTraceId: uuid("agent_trace_id").references(() => agentTraces.id, {
      onDelete: "set null",
    }),
    dataSource: text("data_source"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("primer_data_company_id_idx").on(table.companyId),
    index("primer_data_primer_id_idx").on(table.primerId),
    index("primer_data_year_idx").on(table.reportingYear),
    unique("primer_data_unique").on(
      table.companyId,
      table.primerId,
      table.reportingYear
    ),
  ]
);

// ─── Scores ───────────────────────────────────────────────────────────────────

export const scores = pgTable(
  "scores",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    primerId: uuid("primer_id")
      .notNull()
      .references(() => primers.id, { onDelete: "cascade" }),
    primerDataId: uuid("primer_data_id").references(() => primerData.id, {
      onDelete: "set null",
    }),
    reportingYear: integer("reporting_year").notNull(),
    scoreValue: real("score_value").notNull(), // 0–100
    percentileRank: real("percentile_rank"), // 0–100
    methodologyVersion: text("methodology_version").notNull().default("1.0.0"),
    computedAt: timestamp("computed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
  },
  (table) => [
    index("scores_company_id_idx").on(table.companyId),
    index("scores_primer_id_idx").on(table.primerId),
    index("scores_year_idx").on(table.reportingYear),
    unique("scores_unique").on(
      table.companyId,
      table.primerId,
      table.reportingYear
    ),
  ]
);

// ─── Evaluation Jobs ──────────────────────────────────────────────────────────

export const evaluationJobs = pgTable(
  "evaluation_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    primerCode: text("primer_code").notNull(),
    reportingYear: integer("reporting_year").notNull(),
    status: jobStatusEnum("status").notNull().default("queued"),
    rawInput: jsonb("raw_input").notNull(),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("jobs_company_id_idx").on(table.companyId),
    index("jobs_status_idx").on(table.status),
  ]
);

// ─── Relations ────────────────────────────────────────────────────────────────

export const companiesRelations = relations(companies, ({ many }) => ({
  primerData: many(primerData),
  scores: many(scores),
  jobs: many(evaluationJobs),
}));

export const primersRelations = relations(primers, ({ many }) => ({
  primerData: many(primerData),
  scores: many(scores),
}));

export const primerDataRelations = relations(primerData, ({ one }) => ({
  company: one(companies, {
    fields: [primerData.companyId],
    references: [companies.id],
  }),
  primer: one(primers, {
    fields: [primerData.primerId],
    references: [primers.id],
  }),
  agentTrace: one(agentTraces, {
    fields: [primerData.agentTraceId],
    references: [agentTraces.id],
  }),
  score: one(scores, {
    fields: [primerData.id],
    references: [scores.primerDataId],
  }),
}));

export const scoresRelations = relations(scores, ({ one }) => ({
  company: one(companies, {
    fields: [scores.companyId],
    references: [companies.id],
  }),
  primer: one(primers, {
    fields: [scores.primerId],
    references: [primers.id],
  }),
  primerData: one(primerData, {
    fields: [scores.primerDataId],
    references: [primerData.id],
  }),
}));

// ─── JSONB Types ──────────────────────────────────────────────────────────────

export interface ValidationRules {
  required_fields: string[];
  numeric_ranges?: Record<string, { min?: number; max?: number }>;
  constraints?: string[];
}
