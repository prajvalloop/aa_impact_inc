// ─── Raw Input Types ──────────────────────────────────────────────────────────

export interface P001Input {
  company_id: string;
  reporting_year: number;
  scope_1_co2_tonnes: number;
  revenue_usd_millions: number;
  methodology: string;
  assurance_level?: string;
  data_source?: string;
  industry_group: string;
}

export interface P002Input {
  company_id: string;
  reporting_year: number;
  board_size: number;
  female_directors: number;
  independent_directors?: number;
  diversity_policy_documented?: boolean;
  data_source?: string;
  industry_group: string;
}

export interface P003Input {
  company_id: string;
  reporting_year: number;
  supplier_count: number;
  audited_suppliers: number;
  suppliers_with_code_of_conduct: number;
  documented_human_rights_policy: boolean;
  grievance_mechanism_exists: boolean;
  incident_count_12mo: number;
  data_source?: string;
  industry_group: string;
}

export type PrimerInput = P001Input | P002Input | P003Input;

// ─── Scored Output Types ──────────────────────────────────────────────────────

export interface ScoredResult {
  primerCode: string;
  primerName: string;
  scoreValue: number; // 0–100
  percentileRank: number; // 0–100
  methodologyVersion: string;
  metadata: Record<string, unknown>;
  agentTraceId?: string;
  confidenceScore?: number;
}

export interface P001ScoredResult extends ScoredResult {
  primerCode: "P-001";
  metadata: {
    intensity_tco2_per_m_revenue: number;
    peer_avg_intensity: number;
    raw_co2_tonnes: number;
    raw_revenue_usd_millions: number;
    assurance_level: string;
  };
}

export interface P002ScoredResult extends ScoredResult {
  primerCode: "P-002";
  metadata: {
    diversity_ratio: number;
    tsx60_benchmark: number;
    female_directors: number;
    board_size: number;
    diversity_policy_documented: boolean;
  };
}

export interface P003ScoredResult extends ScoredResult {
  primerCode: "P-003";
  metadata: {
    audit_coverage_ratio: number;
    code_of_conduct_ratio: number;
    has_human_rights_policy: boolean;
    has_grievance_mechanism: boolean;
    incident_count_12mo: number;
    rubric_breakdown: {
      audit_coverage: number;
      code_of_conduct: number;
      documented_policies: number;
      grievance_mechanism: number;
      incident_penalty: number;
    };
    llm_assessment?: LLMAssessment;
  };
}

// ─── LLM Assessment ───────────────────────────────────────────────────────────

export interface LLMAssessment {
  overall_risk_level: "low" | "medium" | "high" | "critical";
  key_risks: string[];
  recommendations: string[];
  qualitative_score_adjustment: number; // -10 to +10
  confidence: "low" | "medium" | "high";
  reasoning: string;
}

// ─── Validation Types ─────────────────────────────────────────────────────────

export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

// ─── Graph State ──────────────────────────────────────────────────────────────

export interface GraphState {
  companyId: string;
  companyName: string;
  reportingYear: number;
  industryGroup: string;

  // Raw inputs keyed by primer code
  primerInputs: {
    "P-001"?: P001Input;
    "P-002"?: P002Input;
    "P-003"?: P003Input;
  };

  // Validation results keyed by primer code
  validationResults: {
    "P-001"?: ValidationResult;
    "P-002"?: ValidationResult;
    "P-003"?: ValidationResult;
  };

  // Scored results keyed by primer code
  scoredResults: {
    "P-001"?: P001ScoredResult;
    "P-002"?: P002ScoredResult;
    "P-003"?: P003ScoredResult;
  };

  // Execution errors
  errors: string[];

  // Persistence status
  persisted: boolean;
}

// ─── API Response Types ───────────────────────────────────────────────────────

export interface AgentTraceResponse {
  id: string;
  agentName: string;
  inputSnapshot: unknown;
  outputSnapshot: unknown;
  executionDurationMs: number;
  llmModelUsed: string | null;
  createdAt: Date;
}

export interface ScoreResponse {
  id: string;
  companyId: string;
  primerCode: string;
  primerName: string;
  category: "E" | "S" | "G";
  reportingYear: number;
  scoreValue: number;
  percentileRank: number | null;
  methodologyVersion: string;
  computedAt: Date;
  metadata: Record<string, unknown> | null;
  agentTrace?: AgentTraceResponse;
}

export interface PillarAverages {
  E: number | null;
  S: number | null;
  G: number | null;
  overall: number | null;
}
