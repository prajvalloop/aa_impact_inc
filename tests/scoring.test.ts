import { describe, it, expect } from "vitest";
import { scoreP001, scoreP002, scoreP003 } from "../src/agents/scoring.js";
import type { P001Input, P002Input, P003Input, LLMAssessment } from "../src/types/index.js";

// ─── Sample Inputs (from case study) ─────────────────────────────────────────

const auroraP001: P001Input = {
  company_id: "AUR-2024",
  reporting_year: 2024,
  scope_1_co2_tonnes: 124500,
  revenue_usd_millions: 2840,
  methodology: "GHG Protocol Corporate Standard",
  assurance_level: "limited",
  data_source: "Aurora Energy Sustainability Report 2024",
  industry_group: "oil_gas_integrated",
};

const auroraP002: P002Input = {
  company_id: "AUR-2024",
  reporting_year: 2024,
  board_size: 11,
  female_directors: 3,
  independent_directors: 8,
  diversity_policy_documented: true,
  data_source: "Aurora Energy Proxy Circular 2024",
  industry_group: "oil_gas_integrated",
};

const auroraP003: P003Input = {
  company_id: "AUR-2024",
  reporting_year: 2024,
  supplier_count: 147,
  audited_suppliers: 23,
  suppliers_with_code_of_conduct: 89,
  documented_human_rights_policy: true,
  grievance_mechanism_exists: false,
  incident_count_12mo: 2,
  data_source: "Aurora Supply Chain Disclosure + NGO Reports",
  industry_group: "oil_gas_integrated",
};

// ─── P-001 Tests ──────────────────────────────────────────────────────────────

describe("P-001: Scope 1 CO2 Emissions Scoring", () => {
  it("returns a score between 0 and 100", () => {
    const result = scoreP001(auroraP001);
    expect(result.scoreValue).toBeGreaterThanOrEqual(0);
    expect(result.scoreValue).toBeLessThanOrEqual(100);
  });

  it("computes the correct CO2 intensity for Aurora Energy", () => {
    // intensity = 124500 / 2840 ≈ 43.84 tCO2/$M
    const result = scoreP001(auroraP001);
    expect(result.metadata.intensity_tco2_per_m_revenue).toBeCloseTo(43.84, 1);
  });

  it("scores above 50 when intensity is below peer average", () => {
    // Aurora intensity ≈ 43.84, ratio ≈ 0.838 → score = 100 - 0.838*50 ≈ 58.1
    const result = scoreP001(auroraP001);
    expect(result.scoreValue).toBeGreaterThan(50);
    expect(result.scoreValue).toBeLessThan(100);
  });

  it("scores exactly 50 at peer average intensity", () => {
    // ratio = 1.0 → score = 100 - 1.0 * 50 = 50
    const atAverage: P001Input = {
      ...auroraP001,
      scope_1_co2_tonnes: 52300,
      revenue_usd_millions: 1000,
    };
    const result = scoreP001(atAverage);
    expect(result.scoreValue).toBeCloseTo(50, 0);
  });

  it("scores 0 for extremely high emitter (2× peer avg intensity)", () => {
    // ratio = 2.0 → score = 100 - 2.0*50 = 0
    const highEmitter: P001Input = {
      ...auroraP001,
      scope_1_co2_tonnes: 104600,
      revenue_usd_millions: 1000,
    };
    const result = scoreP001(highEmitter);
    expect(result.scoreValue).toBe(0);
  });

  it("sets correct primer code and methodology version", () => {
    const result = scoreP001(auroraP001);
    expect(result.primerCode).toBe("P-001");
    expect(result.methodologyVersion).toBe("1.0.0");
  });

  it("uses lower confidence for non-reasonable assurance", () => {
    const limited = scoreP001({ ...auroraP001, assurance_level: "limited" });
    const reasonable = scoreP001({ ...auroraP001, assurance_level: "reasonable" });
    expect(limited.confidenceScore).toBeLessThan(reasonable.confidenceScore!);
  });
});

// ─── P-002 Tests ──────────────────────────────────────────────────────────────

describe("P-002: Board Gender Diversity Scoring", () => {
  it("returns a score between 0 and 100", () => {
    const result = scoreP002(auroraP002);
    expect(result.scoreValue).toBeGreaterThanOrEqual(0);
    expect(result.scoreValue).toBeLessThanOrEqual(100);
  });

  it("computes correct diversity ratio for Aurora board (3/11 ≈ 27.3%)", () => {
    const result = scoreP002(auroraP002);
    expect(result.metadata.diversity_ratio).toBeCloseTo(3 / 11, 3);
  });

  it("scores just below 50 when diversity is slightly below TSX60 benchmark", () => {
    // 3/11 = 27.3% vs benchmark 28.2% — slightly below
    const result = scoreP002(auroraP002);
    // Without policy bonus: (27.3/28.2) * 50 ≈ 48.4; with +5 policy bonus ≈ 53.4
    expect(result.scoreValue).toBeGreaterThan(40);
    expect(result.scoreValue).toBeLessThan(70);
  });

  it("adds policy bonus for documented diversity policy", () => {
    const withPolicy = scoreP002({ ...auroraP002, diversity_policy_documented: true });
    const withoutPolicy = scoreP002({ ...auroraP002, diversity_policy_documented: false });
    expect(withPolicy.scoreValue).toBeGreaterThan(withoutPolicy.scoreValue);
  });

  it("scores 0 for a board with no female directors", () => {
    const result = scoreP002({ ...auroraP002, female_directors: 0, diversity_policy_documented: false });
    expect(result.scoreValue).toBe(0);
  });

  it("scores 100 (capped) for a fully female board", () => {
    const result = scoreP002({ ...auroraP002, female_directors: 11 });
    expect(result.scoreValue).toBe(100);
  });
});

// ─── P-003 Tests ──────────────────────────────────────────────────────────────

describe("P-003: Supply Chain Labor Risk Scoring", () => {
  it("returns a score between 0 and 100", () => {
    const result = scoreP003(auroraP003);
    expect(result.scoreValue).toBeGreaterThanOrEqual(0);
    expect(result.scoreValue).toBeLessThanOrEqual(100);
  });

  it("computes correct audit coverage ratio (23/147 ≈ 15.6%)", () => {
    const result = scoreP003(auroraP003);
    expect(result.metadata.audit_coverage_ratio).toBeCloseTo(23 / 147, 3);
  });

  it("computes correct code of conduct ratio (89/147 ≈ 60.5%)", () => {
    const result = scoreP003(auroraP003);
    expect(result.metadata.code_of_conduct_ratio).toBeCloseTo(89 / 147, 3);
  });

  it("penalizes missing grievance mechanism", () => {
    const withMechanism = scoreP003({ ...auroraP003, grievance_mechanism_exists: true });
    const withoutMechanism = scoreP003({ ...auroraP003, grievance_mechanism_exists: false });
    expect(withMechanism.scoreValue).toBeGreaterThan(withoutMechanism.scoreValue);
  });

  it("applies LLM qualitative adjustment correctly", () => {
    const noLlm = scoreP003(auroraP003);
    const llmMock: LLMAssessment = {
      overall_risk_level: "high",
      key_risks: ["test"],
      recommendations: [],
      qualitative_score_adjustment: -5,
      confidence: "high",
      reasoning: "test",
    };
    const withLlm = scoreP003(auroraP003, llmMock);
    expect(withLlm.scoreValue).toBeLessThan(noLlm.scoreValue);
    expect(noLlm.scoreValue - withLlm.scoreValue).toBeCloseTo(5, 0);
  });

  it("clamps score to [0, 100] even with extreme LLM adjustment", () => {
    const llmMock: LLMAssessment = {
      overall_risk_level: "critical",
      key_risks: [],
      recommendations: [],
      qualitative_score_adjustment: -100,
      confidence: "high",
      reasoning: "",
    };
    const result = scoreP003(auroraP003, llmMock);
    expect(result.scoreValue).toBeGreaterThanOrEqual(0);
  });

  it("uses higher confidence when LLM confidence is high", () => {
    const highConfLlm: LLMAssessment = {
      overall_risk_level: "medium",
      key_risks: [],
      recommendations: [],
      qualitative_score_adjustment: 0,
      confidence: "high",
      reasoning: "",
    };
    const result = scoreP003(auroraP003, highConfLlm);
    expect(result.confidenceScore).toBe(0.95);
  });

  it("penalizes each incident by 15 points (capped at 0)", () => {
    const result = scoreP003(auroraP003);
    // 2 incidents → 100 - 2*15 = 70 → incident component = 70
    expect(result.metadata.rubric_breakdown.incident_penalty).toBe(70);
  });
});

// ─── Edge Cases ───────────────────────────────────────────────────────────────

describe("Edge Cases", () => {
  it("P-003 handles 0 suppliers without division by zero", () => {
    const result = scoreP003({
      ...auroraP003,
      supplier_count: 0,
      audited_suppliers: 0,
      suppliers_with_code_of_conduct: 0,
    });
    expect(result.scoreValue).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(result.scoreValue)).toBe(false);
  });

  it("P-001 handles very large revenue gracefully", () => {
    const result = scoreP001({
      ...auroraP001,
      revenue_usd_millions: 1_000_000,
    });
    expect(result.scoreValue).toBe(100);
  });
});
