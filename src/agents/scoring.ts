import type {
  P001Input,
  P002Input,
  P003Input,
  P001ScoredResult,
  P002ScoredResult,
  P003ScoredResult,
  LLMAssessment,
} from "../types/index.js";

// ─── Benchmark Constants ──────────────────────────────────────────────────────

/** Peer average CO2 intensity for oil_gas_integrated (tCO2 per $M revenue) */
const P001_PEER_AVG_INTENSITY = 52.3;
/** TSX60 average female board representation */
const P002_TSX60_AVG = 0.282; // 28.2%
const METHODOLOGY_VERSION = "1.0.0";

// ─── P-001: Scope 1 CO2 Emissions ────────────────────────────────────────────

/**
 * Scores based on CO2 intensity ratio vs peer benchmark.
 * Lower intensity = better score.
 * Score formula: clamp(100 - ratio * 50, 0, 100)
 * - At peer average (ratio = 1.0): score = 50
 * - At 50% of peer avg (ratio = 0.5): score = 75
 * - At 2× peer avg (ratio = 2.0): score = 0
 */
export function scoreP001(input: P001Input): P001ScoredResult {
  const intensity =
    input.scope_1_co2_tonnes / input.revenue_usd_millions;
  const ratio = intensity / P001_PEER_AVG_INTENSITY;

  // Linear scoring: ratio < 1 → above 50, ratio > 1 → below 50
  const rawScore = 100 - ratio * 50;
  const scoreValue = clamp(rawScore, 0, 100);

  // Percentile: same linear proxy as score
  const percentileRank = clamp(rawScore, 5, 95);

  return {
    primerCode: "P-001",
    primerName: "Scope 1 CO2 Emissions",
    scoreValue: round(scoreValue),
    percentileRank: round(percentileRank),
    methodologyVersion: METHODOLOGY_VERSION,
    confidenceScore: input.assurance_level === "reasonable" ? 0.95 : 0.75,
    metadata: {
      intensity_tco2_per_m_revenue: round(intensity, 2),
      peer_avg_intensity: P001_PEER_AVG_INTENSITY,
      raw_co2_tonnes: input.scope_1_co2_tonnes,
      raw_revenue_usd_millions: input.revenue_usd_millions,
      assurance_level: input.assurance_level ?? "none",
    },
  };
}

// ─── P-002: Board Gender Diversity ───────────────────────────────────────────

/**
 * Scores based on female representation ratio vs TSX60 average (28.2%).
 * Score formula: clamp((ratio / tsx60_avg) * 50, 0, 100)
 * - At TSX60 avg (28.2%): score = 50
 * - At 56.4% female: score = 100
 * - At 0%: score = 0
 * Bonus points for documented diversity policy (+5).
 */
export function scoreP002(input: P002Input): P002ScoredResult {
  const diversityRatio = input.female_directors / input.board_size;
  const ratioVsBenchmark = diversityRatio / P002_TSX60_AVG;

  let rawScore = ratioVsBenchmark * 50;

  // Policy documentation bonus
  if (input.diversity_policy_documented) rawScore += 5;

  const scoreValue = clamp(rawScore, 0, 100);
  const percentileRank = clamp(ratioVsBenchmark * 50, 5, 95);

  return {
    primerCode: "P-002",
    primerName: "Board Gender Diversity",
    scoreValue: round(scoreValue),
    percentileRank: round(percentileRank),
    methodologyVersion: METHODOLOGY_VERSION,
    confidenceScore: 0.95,
    metadata: {
      diversity_ratio: round(diversityRatio, 4),
      tsx60_benchmark: P002_TSX60_AVG,
      female_directors: input.female_directors,
      board_size: input.board_size,
      diversity_policy_documented: input.diversity_policy_documented ?? false,
    },
  };
}

// ─── P-003: Supply Chain Labor Risk ──────────────────────────────────────────

/**
 * Weighted rubric scoring:
 *   - audited_suppliers ratio      30%
 *   - code_of_conduct coverage     25%
 *   - documented policies          20%
 *   - grievance mechanism          15%
 *   - incident penalty             10%
 *
 * Each component scores 0–100, then weighted sum gives final 0–100.
 * An optional LLM qualitative adjustment of ±10 points is applied.
 */
export function scoreP003(
  input: P003Input,
  llmAssessment?: LLMAssessment
): P003ScoredResult {
  const auditRatio =
    input.supplier_count > 0
      ? input.audited_suppliers / input.supplier_count
      : 0;

  const cocRatio =
    input.supplier_count > 0
      ? input.suppliers_with_code_of_conduct / input.supplier_count
      : 0;

  const policyScore = input.documented_human_rights_policy ? 100 : 0;
  const grievanceScore = input.grievance_mechanism_exists ? 100 : 0;

  // Incident penalty: 0 incidents = 100, each incident reduces by 15 (min 0)
  const incidentScore = clamp(100 - input.incident_count_12mo * 15, 0, 100);

  const rubricBreakdown = {
    audit_coverage: round(auditRatio * 100),
    code_of_conduct: round(cocRatio * 100),
    documented_policies: policyScore,
    grievance_mechanism: grievanceScore,
    incident_penalty: incidentScore,
  };

  // Weighted sum
  const weightedScore =
    rubricBreakdown.audit_coverage * 0.3 +
    rubricBreakdown.code_of_conduct * 0.25 +
    rubricBreakdown.documented_policies * 0.2 +
    rubricBreakdown.grievance_mechanism * 0.15 +
    rubricBreakdown.incident_penalty * 0.1;

  // Apply LLM adjustment if present
  const adjustment = llmAssessment?.qualitative_score_adjustment ?? 0;
  const scoreValue = clamp(weightedScore + adjustment, 0, 100);

  // Percentile approximation
  const percentileRank = clamp(scoreValue, 5, 95);

  // Confidence score considers LLM confidence
  const llmConfidenceMap = { high: 0.95, medium: 0.8, low: 0.65 };
  const confidenceScore = llmAssessment
    ? llmConfidenceMap[llmAssessment.confidence]
    : 0.7;

  return {
    primerCode: "P-003",
    primerName: "Supply Chain Labor Risk",
    scoreValue: round(scoreValue),
    percentileRank: round(percentileRank),
    methodologyVersion: METHODOLOGY_VERSION,
    confidenceScore,
    metadata: {
      audit_coverage_ratio: round(auditRatio, 4),
      code_of_conduct_ratio: round(cocRatio, 4),
      has_human_rights_policy: input.documented_human_rights_policy,
      has_grievance_mechanism: input.grievance_mechanism_exists,
      incident_count_12mo: input.incident_count_12mo,
      rubric_breakdown: rubricBreakdown,
      // only include llm_assessment when defined (exactOptionalPropertyTypes)
      ...(llmAssessment ? { llm_assessment: llmAssessment } : {}),
    },
  };
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function round(value: number, decimals = 1): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}
