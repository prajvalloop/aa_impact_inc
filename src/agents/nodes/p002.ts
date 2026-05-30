import type { GraphState } from "../../types/index.js";
import { scoreP002 } from "../scoring.js";
import { P002_SYSTEM_PROMPT } from "../prompts/index.js";

/**
 * P-002 Agent Node: Board Gender Diversity
 *
 * Validates board composition data, computes diversity ratio,
 * and scores against the TSX60 average (28.2% female representation).
 */
export async function p002AgentNode(
  state: GraphState
): Promise<Partial<GraphState>> {
  const input = state.primerInputs["P-002"];
  const validation = state.validationResults["P-002"];

  if (!input || !validation?.isValid) {
    return {};
  }

  const startTime = Date.now();

  console.log(`[P-002 Agent] Processing Board Diversity for company ${input.company_id}`);
  console.log(P002_SYSTEM_PROMPT.slice(0, 100) + "...");

  const result = scoreP002(input);

  const durationMs = Date.now() - startTime;

  const logMetadata = {
    _agent: "P-002",
    _duration_ms: durationMs,
    diversity_ratio: result.metadata.diversity_ratio,
    tsx60_benchmark: result.metadata.tsx60_benchmark,
    score: result.scoreValue,
    percentile: result.percentileRank,
  };
  console.log(`[P-002 Agent] Complete:`, logMetadata);

  return {
    scoredResults: {
      ...state.scoredResults,
      "P-002": result,
    },
  };
}
