import Anthropic from "@anthropic-ai/sdk";
import * as dotenv from "dotenv";
import type { GraphState, LLMAssessment, P003Input } from "../../types/index.js";
import { scoreP003 } from "../scoring.js";
import { P003_SYSTEM_PROMPT } from "../prompts/index.js";

dotenv.config();

const MOCK_LLM_RESPONSE: LLMAssessment = {
  overall_risk_level: "medium",
  key_risks: [
    "Low audit coverage (15.6% of suppliers audited) leaves significant blind spots",
    "Absence of grievance mechanism limits ability to detect and resolve labor violations",
    "2 incidents in the past 12 months signals active supply chain risk",
  ],
  recommendations: [
    "Increase supplier audit coverage to at least 30% annually, prioritizing high-risk geographies",
    "Implement a confidential grievance mechanism accessible to supplier workers",
    "Develop a supplier capacity-building program to accelerate code of conduct adoption (60.5% coverage)",
  ],
  qualitative_score_adjustment: -3,
  confidence: "medium",
  reasoning:
    "Aurora Energy has foundational policies (human rights policy, 60.5% CoC coverage) but execution gaps — particularly no grievance mechanism and low audit coverage — represent meaningful social risk for an oil & gas company with 147 suppliers. The 2 incidents confirm the risk is not theoretical.",
};

/**
 * P-003 Agent Node: Supply Chain Labor Risk
 *
 * Uses a weighted rubric + LLM qualitative assessment to score
 * supply chain labor practices. Falls back to mock when no API key is set.
 */
export async function p003AgentNode(
  state: GraphState
): Promise<Partial<GraphState>> {
  const input = state.primerInputs["P-003"];
  const validation = state.validationResults["P-003"];

  if (!input || !validation?.isValid) {
    return {};
  }

  const startTime = Date.now();
  console.log(`[P-003 Agent] Processing Supply Chain Labor Risk for ${input.company_id}`);

  let llmAssessment: LLMAssessment | undefined;
  let llmModel: string | undefined;

  const useMock =
    process.env["USE_MOCK_LLM"] === "true" || !process.env["ANTHROPIC_API_KEY"];

  if (useMock) {
    console.log("[P-003 Agent] Using mock LLM response (set ANTHROPIC_API_KEY to use real LLM)");
    llmAssessment = MOCK_LLM_RESPONSE;
    llmModel = "mock";
  } else {
    const result = await callAnthropicForP003(input);
    llmAssessment = result.assessment;
    llmModel = result.model;
  }

  const scoredResult = scoreP003(input, llmAssessment);
  scoredResult.metadata.llm_assessment = llmAssessment;

  // Store model used for tracing
  (scoredResult as typeof scoredResult & { _llmModel?: string })._llmModel =
    llmModel;

  const durationMs = Date.now() - startTime;
  console.log(`[P-003 Agent] Complete in ${durationMs}ms`, {
    score: scoredResult.scoreValue,
    risk_level: llmAssessment?.overall_risk_level,
    llm_model: llmModel,
  });

  return {
    scoredResults: {
      ...state.scoredResults,
      "P-003": scoredResult,
    },
  };
}

// ─── LLM Call ────────────────────────────────────────────────────────────────

async function callAnthropicForP003(
  input: P003Input
): Promise<{ assessment: LLMAssessment; model: string }> {
  const client = new Anthropic({
    apiKey: process.env["ANTHROPIC_API_KEY"],
  });

  const userMessage = `Please assess the supply chain labor risk for this company disclosure:

${JSON.stringify(input, null, 2)}

Return ONLY the JSON assessment object as specified in your instructions. No additional text.`;

  const model = "claude-haiku-4-5-20251001";

  const response = await client.messages.create({
    model,
    max_tokens: 1024,
    system: P003_SYSTEM_PROMPT,
    messages: [{ role: "user", content: userMessage }],
  });

  const text =
    response.content[0]?.type === "text" ? response.content[0].text : "";

  // Extract JSON from response
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    console.warn("[P-003 Agent] Could not parse LLM JSON, falling back to mock");
    return { assessment: MOCK_LLM_RESPONSE, model };
  }

  const parsed = JSON.parse(jsonMatch[0]) as LLMAssessment;

  // Validate the adjustment is within bounds
  parsed.qualitative_score_adjustment = Math.max(
    -10,
    Math.min(10, parsed.qualitative_score_adjustment)
  );

  return { assessment: parsed, model };
}
