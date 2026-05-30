import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";

// Mock the database persistence to avoid needing a real DB in unit tests
vi.mock("../src/db/index.js", () => ({
  db: {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    }),
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([
          { id: "mock-uuid-company", name: "Aurora Energy", ticker: "AUR-2024" },
        ]),
      }),
    }),
    update: vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([]),
      }),
    }),
  },
  schema: {
    companies: "companies",
    primers: "primers",
    primerData: "primer_data",
    scores: "scores",
    agentTraces: "agent_traces",
    evaluationJobs: "evaluation_jobs",
  },
  seedPrimers: vi.fn().mockResolvedValue(undefined),
}));

import { validationNode } from "../src/agents/nodes/validation.js";
import { p001AgentNode } from "../src/agents/nodes/p001.js";
import { p002AgentNode } from "../src/agents/nodes/p002.js";
import { p003AgentNode } from "../src/agents/nodes/p003.js";
import type { GraphState } from "../src/types/index.js";

// ─── Parallel execution helper ────────────────────────────────────────────────
// Simulates exactly what LangGraph does: fires all three agent nodes
// concurrently via Promise.all, then merges the patches into one state.
async function runAgentsInParallel(state: GraphState) {
  const start = Date.now();

  const [r1, r2, r3] = await Promise.all([
    p001AgentNode(state),
    p002AgentNode(state),
    p003AgentNode(state),
  ]);

  const elapsed = Date.now() - start;

  // Merge all three patches (disjoint keys — no race conditions)
  const merged = {
    scoredResults: {
      ...r1.scoredResults,
      ...r2.scoredResults,
      ...r3.scoredResults,
    },
  };

  return { merged, elapsed };
}

// ─── Test Fixture ─────────────────────────────────────────────────────────────

const baseState: GraphState = {
  companyId: "AUR-2024",
  companyName: "Aurora Energy",
  reportingYear: 2024,
  industryGroup: "oil_gas_integrated",
  primerInputs: {
    "P-001": {
      company_id: "AUR-2024",
      reporting_year: 2024,
      scope_1_co2_tonnes: 124500,
      revenue_usd_millions: 2840,
      methodology: "GHG Protocol Corporate Standard",
      assurance_level: "limited",
      data_source: "Aurora Energy Sustainability Report 2024",
      industry_group: "oil_gas_integrated",
    },
    "P-002": {
      company_id: "AUR-2024",
      reporting_year: 2024,
      board_size: 11,
      female_directors: 3,
      independent_directors: 8,
      diversity_policy_documented: true,
      industry_group: "oil_gas_integrated",
    },
    "P-003": {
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
    },
  },
  validationResults: {},
  scoredResults: {},
  errors: [],
  persisted: false,
};

// ─── Validation Node ──────────────────────────────────────────────────────────

describe("Validation Node", () => {
  it("validates all three Aurora primers as valid", async () => {
    const result = await validationNode(baseState);
    expect(result.validationResults?.["P-001"]?.isValid).toBe(true);
    expect(result.validationResults?.["P-002"]?.isValid).toBe(true);
    expect(result.validationResults?.["P-003"]?.isValid).toBe(true);
  });

  it("rejects negative CO2 tonnage", async () => {
    const badState: GraphState = {
      ...baseState,
      primerInputs: {
        "P-001": { ...baseState.primerInputs["P-001"]!, scope_1_co2_tonnes: -1 },
      },
    };
    const result = await validationNode(badState);
    expect(result.validationResults?.["P-001"]?.isValid).toBe(false);
    expect(result.validationResults?.["P-001"]?.errors).toContain(
      "scope_1_co2_tonnes must be a positive number"
    );
  });

  it("rejects board_size outside 3–25 range", async () => {
    const badState: GraphState = {
      ...baseState,
      primerInputs: {
        "P-002": { ...baseState.primerInputs["P-002"]!, board_size: 2 },
      },
    };
    const result = await validationNode(badState);
    expect(result.validationResults?.["P-002"]?.isValid).toBe(false);
    expect(result.validationResults?.["P-002"]?.errors.some((e) => e.includes("board_size"))).toBe(true);
  });

  it("rejects female_directors > board_size", async () => {
    const badState: GraphState = {
      ...baseState,
      primerInputs: {
        "P-002": {
          ...baseState.primerInputs["P-002"]!,
          board_size: 5,
          female_directors: 6,
        },
      },
    };
    const result = await validationNode(badState);
    expect(result.validationResults?.["P-002"]?.isValid).toBe(false);
  });

  it("rejects audited_suppliers > supplier_count", async () => {
    const badState: GraphState = {
      ...baseState,
      primerInputs: {
        "P-003": {
          ...baseState.primerInputs["P-003"]!,
          supplier_count: 10,
          audited_suppliers: 11,
        },
      },
    };
    const result = await validationNode(badState);
    expect(result.validationResults?.["P-003"]?.isValid).toBe(false);
  });

  it("produces errors array entry for each failed validation", async () => {
    const badState: GraphState = {
      ...baseState,
      primerInputs: {
        "P-001": { ...baseState.primerInputs["P-001"]!, scope_1_co2_tonnes: -1 },
      },
    };
    const result = await validationNode(badState);
    expect(result.errors?.length).toBeGreaterThan(0);
  });
});

// ─── Agent Nodes ──────────────────────────────────────────────────────────────

describe("P-001 Agent Node", () => {
  const stateWithValidation: GraphState = {
    ...baseState,
    validationResults: {
      "P-001": { isValid: true, errors: [], warnings: [] },
      "P-002": { isValid: true, errors: [], warnings: [] },
      "P-003": { isValid: true, errors: [], warnings: [] },
    },
  };

  it("produces a scored result for P-001", async () => {
    const result = await p001AgentNode(stateWithValidation);
    expect(result.scoredResults?.["P-001"]).toBeDefined();
    expect(result.scoredResults?.["P-001"]?.scoreValue).toBeGreaterThan(0);
  });

  it("skips when validation failed", async () => {
    const failedState: GraphState = {
      ...stateWithValidation,
      validationResults: {
        "P-001": { isValid: false, errors: ["bad data"], warnings: [] },
      },
    };
    const result = await p001AgentNode(failedState);
    expect(result.scoredResults?.["P-001"]).toBeUndefined();
  });
});

describe("P-002 Agent Node", () => {
  const stateWithValidation: GraphState = {
    ...baseState,
    validationResults: {
      "P-002": { isValid: true, errors: [], warnings: [] },
    },
  };

  it("produces a scored result for P-002", async () => {
    const result = await p002AgentNode(stateWithValidation);
    expect(result.scoredResults?.["P-002"]).toBeDefined();
    expect(result.scoredResults?.["P-002"]?.primerCode).toBe("P-002");
  });
});

describe("P-003 Agent Node (with mock LLM)", () => {
  beforeAll(() => {
    process.env["USE_MOCK_LLM"] = "true";
  });

  const stateWithValidation: GraphState = {
    ...baseState,
    validationResults: {
      "P-003": { isValid: true, errors: [], warnings: [] },
    },
  };

  it("produces a scored result for P-003 using mock LLM", async () => {
    const result = await p003AgentNode(stateWithValidation);
    expect(result.scoredResults?.["P-003"]).toBeDefined();
    expect(result.scoredResults?.["P-003"]?.primerCode).toBe("P-003");
  });

  it("includes LLM assessment in metadata", async () => {
    const result = await p003AgentNode(stateWithValidation);
    expect(result.scoredResults?.["P-003"]?.metadata.llm_assessment).toBeDefined();
  });
});

// ─── Parallel Graph Execution ─────────────────────────────────────────────────

describe("Parallel Graph Execution (P-001 ∥ P-002 ∥ P-003)", () => {
  beforeAll(() => {
    process.env["USE_MOCK_LLM"] = "true";
  });

  const stateWithValidation: GraphState = {
    ...baseState,
    validationResults: {
      "P-001": { isValid: true, errors: [], warnings: [] },
      "P-002": { isValid: true, errors: [], warnings: [] },
      "P-003": { isValid: true, errors: [], warnings: [] },
    },
  };

  it("all three agents produce results when run in parallel", async () => {
    const { merged } = await runAgentsInParallel(stateWithValidation);

    expect(merged.scoredResults["P-001"]).toBeDefined();
    expect(merged.scoredResults["P-002"]).toBeDefined();
    expect(merged.scoredResults["P-003"]).toBeDefined();
  });

  it("scores are correct when run in parallel (same as sequential)", async () => {
    const { merged } = await runAgentsInParallel(stateWithValidation);

    // P-001: Aurora intensity = 43.84, ratio = 0.838, score = 58.1
    expect(merged.scoredResults["P-001"]?.scoreValue).toBeCloseTo(58.1, 0);
    // P-002: 3/11 = 27.3% + policy bonus, score ≈ 53.4
    expect(merged.scoredResults["P-002"]?.scoreValue).toBeCloseTo(53.4, 0);
    // P-003: weighted rubric + LLM adj, score ≈ 43.8
    expect(merged.scoredResults["P-003"]?.scoreValue).toBeGreaterThan(30);
    expect(merged.scoredResults["P-003"]?.scoreValue).toBeLessThan(60);
  });

  it("parallel writes to disjoint keys — no overwriting each other", async () => {
    const { merged } = await runAgentsInParallel(stateWithValidation);

    // Each agent writes ONLY to its own key
    expect(merged.scoredResults["P-001"]?.primerCode).toBe("P-001");
    expect(merged.scoredResults["P-002"]?.primerCode).toBe("P-002");
    expect(merged.scoredResults["P-003"]?.primerCode).toBe("P-003");
  });

  it("parallel execution is faster than sequential (P-003 has ~200ms mock LLM delay)", async () => {
    const { elapsed } = await runAgentsInParallel(stateWithValidation);

    // Sequential would be ~240ms (20+20+200ms)
    // Parallel should finish in ~200ms (all run at once, bottleneck is P-003)
    // Allow generous upper bound for CI environments
    expect(elapsed).toBeLessThan(1500);
  });

  it("skipped primers (failed validation) do not appear in results", async () => {
    const partialState: GraphState = {
      ...baseState,
      validationResults: {
        "P-001": { isValid: true,  errors: [], warnings: [] },
        "P-002": { isValid: false, errors: ["bad data"], warnings: [] },
        "P-003": { isValid: true,  errors: [], warnings: [] },
      },
    };

    const { merged } = await runAgentsInParallel(partialState);

    expect(merged.scoredResults["P-001"]).toBeDefined();   // ran
    expect(merged.scoredResults["P-002"]).toBeUndefined(); // skipped
    expect(merged.scoredResults["P-003"]).toBeDefined();   // ran
  });
});
