import { z } from "zod";

// ─── Shared ───────────────────────────────────────────────────────────────────

export const PrimerCodeSchema = z.enum(["P-001", "P-002", "P-003"]);

// ─── Primer Input Schemas ─────────────────────────────────────────────────────

export const P001InputSchema = z.object({
  primer_code: z.literal("P-001"),
  company_id: z.string().min(1),
  reporting_year: z.number().int().min(2000).max(2100),
  scope_1_co2_tonnes: z.number().positive(),
  revenue_usd_millions: z.number().positive(),
  methodology: z.string().min(1),
  assurance_level: z.enum(["none", "limited", "reasonable"]).optional(),
  data_source: z.string().optional(),
  industry_group: z.string().min(1),
});

export const P002InputSchema = z.object({
  primer_code: z.literal("P-002"),
  company_id: z.string().min(1),
  reporting_year: z.number().int().min(2000).max(2100),
  board_size: z.number().int().min(3).max(25),
  female_directors: z.number().int().min(0),
  independent_directors: z.number().int().min(0).optional(),
  diversity_policy_documented: z.boolean().optional(),
  data_source: z.string().optional(),
  industry_group: z.string().min(1),
});

export const P003InputSchema = z.object({
  primer_code: z.literal("P-003"),
  company_id: z.string().min(1),
  reporting_year: z.number().int().min(2000).max(2100),
  supplier_count: z.number().int().min(0),
  audited_suppliers: z.number().int().min(0),
  suppliers_with_code_of_conduct: z.number().int().min(0),
  documented_human_rights_policy: z.boolean(),
  grievance_mechanism_exists: z.boolean(),
  incident_count_12mo: z.number().int().min(0),
  data_source: z.string().optional(),
  industry_group: z.string().min(1),
});

export const PrimerInputSchema = z.discriminatedUnion("primer_code", [
  P001InputSchema,
  P002InputSchema,
  P003InputSchema,
]);

// ─── Submit Data ──────────────────────────────────────────────────────────────

export const SubmitDataInputSchema = z.object({
  company_name: z.string().min(1),
  // Accepts a single primer OR an array of up to 3 primers (one per code)
  data: z.union([PrimerInputSchema, z.array(PrimerInputSchema).min(1).max(3)]),
});

export const SubmitDataOutputSchema = z.object({
  job_id: z.string().uuid(),
  status: z.enum(["queued", "processing", "completed", "failed"]),
  message: z.string(),
});

// ─── Get Score ────────────────────────────────────────────────────────────────

export const GetScoreInputSchema = z.object({
  companyId: z.string().min(1),
  primerCode: PrimerCodeSchema,
  year: z.number().int().min(2000).max(2100),
});

export const AgentTraceSchema = z.object({
  id: z.string().uuid(),
  agentName: z.string(),
  inputSnapshot: z.unknown(),
  outputSnapshot: z.unknown(),
  executionDurationMs: z.number(),
  llmModelUsed: z.string().nullable(),
  createdAt: z.date(),
});

export const ScoreSchema = z.object({
  id: z.string().uuid(),
  companyId: z.string(),
  primerCode: z.string(),
  primerName: z.string(),
  category: z.enum(["E", "S", "G"]),
  reportingYear: z.number(),
  scoreValue: z.number(),
  percentileRank: z.number().nullable(),
  methodologyVersion: z.string(),
  computedAt: z.date(),
  metadata: z.record(z.unknown()).nullable(),
  agentTrace: AgentTraceSchema.optional(),
});

// ─── List Scores ──────────────────────────────────────────────────────────────

export const ListScoresInputSchema = z.object({
  companyId: z.string().min(1),
  year: z.number().int().min(2000).max(2100),
});

export const PillarAveragesSchema = z.object({
  E: z.number().nullable(),
  S: z.number().nullable(),
  G: z.number().nullable(),
  overall: z.number().nullable(),
});

export const ListScoresOutputSchema = z.object({
  companyId: z.string(),
  year: z.number(),
  scores: z.array(ScoreSchema),
  pillarAverages: PillarAveragesSchema,
});

// ─── Get Agent Trace ──────────────────────────────────────────────────────────

export const GetAgentTraceInputSchema = z.object({
  traceId: z.string().uuid(),
});

// ─── Type exports ─────────────────────────────────────────────────────────────

export type SubmitDataInput = z.infer<typeof SubmitDataInputSchema>;
export type SubmitDataOutput = z.infer<typeof SubmitDataOutputSchema>;
export type GetScoreInput = z.infer<typeof GetScoreInputSchema>;
export type ListScoresInput = z.infer<typeof ListScoresInputSchema>;
export type ScoreOutput = z.infer<typeof ScoreSchema>;
export type AgentTraceOutput = z.infer<typeof AgentTraceSchema>;
