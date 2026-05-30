import type { GraphState } from "../../types/index.js";
import { scoreP001 } from "../scoring.js";
import { P001_SYSTEM_PROMPT } from "../prompts/index.js";

/**
 * P-001 Agent Node: Scope 1 CO2 Emissions
 *
 * Validates emission data, computes CO2 intensity metric,
 * and scores against the oil_gas_integrated peer benchmark.
 */
export async function p001AgentNode(
  state: GraphState
): Promise<Partial<GraphState>> {
  const input = state.primerInputs["P-001"];
  const validation = state.validationResults["P-001"];

  // Skip if no input or validation failed
  if (!input || !validation?.isValid) {
    return {};
  }

  const startTime = Date.now();

  console.log(`[P-001 Agent] Processing Scope 1 CO2 for company ${input.company_id}`);
  console.log(P001_SYSTEM_PROMPT.slice(0, 100) + "...");

  const result = scoreP001(input);

  const durationMs = Date.now() - startTime;

  // agentTraceId is optional — will be set by persistence node
  const logMetadata = {
    _agent: "P-001",
    _duration_ms: durationMs,
    _peer_benchmark_intensity: 52.3,
    computed_intensity: result.metadata.intensity_tco2_per_m_revenue,
    score: result.scoreValue,
    percentile: result.percentileRank,
  };
  console.log(`[P-001 Agent] Complete:`, logMetadata);

  return {
    scoredResults: {
      ...state.scoredResults,
      "P-001": result,
    },
  };
}
