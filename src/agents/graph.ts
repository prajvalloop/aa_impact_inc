import { StateGraph, END, START } from "@langchain/langgraph";
import { Annotation } from "@langchain/langgraph";
import type { GraphState } from "../types/index.js";
import { validationNode } from "./nodes/validation.js";
import { p001AgentNode } from "./nodes/p001.js";
import { p002AgentNode } from "./nodes/p002.js";
import { p003AgentNode } from "./nodes/p003.js";
import { persistenceNode } from "./nodes/persistence.js";

// ─── State Annotation ─────────────────────────────────────────────────────────

const GraphStateAnnotation = Annotation.Root({
  companyId: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),
  companyName: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),
  reportingYear: Annotation<number>({
    reducer: (_prev, next) => next,
    default: () => new Date().getFullYear(),
  }),
  industryGroup: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),
  primerInputs: Annotation<GraphState["primerInputs"]>({
    reducer: (prev, next) => ({ ...prev, ...next }),
    default: () => ({}),
  }),
  validationResults: Annotation<GraphState["validationResults"]>({
    reducer: (prev, next) => ({ ...prev, ...next }),
    default: () => ({}),
  }),
  scoredResults: Annotation<GraphState["scoredResults"]>({
    reducer: (prev, next) => ({ ...prev, ...next }),
    default: () => ({}),
  }),
  errors: Annotation<string[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),
  persisted: Annotation<boolean>({
    reducer: (_prev, next) => next,
    default: () => false,
  }),
});

// ─── Conditional Routing ──────────────────────────────────────────────────────

/**
 * After validation, route to agent nodes if at least one primer passed validation.
 * If ALL inputs failed validation, route directly to END.
 */
/**
 * After validation, fan-out to all three agent nodes in parallel,
 * or route to END if every primer failed validation.
 *
 * Returning an array from a conditional function is the LangGraph JS
 * pattern for fan-out — the runtime fires all listed nodes concurrently.
 *
 * Topology:
 *   validate ──► p001_agent ──┐
 *            ──► p002_agent ──┼──► persist ──► END
 *            ──► p003_agent ──┘
 *
 * P-001/P-002/P-003 write to disjoint keys in scoredResults,
 * so concurrent execution is race-condition-free.
 */
function routeAfterValidation(
  state: typeof GraphStateAnnotation.State
): string | string[] {
  const hasValidInput = Object.values(state.validationResults).some(
    (r) => r?.isValid
  );
  // Return array → LangGraph fires all three nodes concurrently (fan-out)
  return hasValidInput ? ["p001_agent", "p002_agent", "p003_agent"] : END;
}

// ─── Graph Definition ─────────────────────────────────────────────────────────

const workflow = new StateGraph(GraphStateAnnotation)
  // Nodes
  .addNode("validate", validationNode)
  .addNode("p001_agent", p001AgentNode)
  .addNode("p002_agent", p002AgentNode)
  .addNode("p003_agent", p003AgentNode)
  .addNode("persist", persistenceNode)

  // Entry: always validate first
  .addEdge(START, "validate")

  // Fan-out after validation (or abort to END)
  .addConditionalEdges("validate", routeAfterValidation)

  // Fan-in: all three agents converge on persist
  .addEdge("p001_agent", "persist")
  .addEdge("p002_agent", "persist")
  .addEdge("p003_agent", "persist")
  .addEdge("persist", END);

export const esgGraph = workflow.compile();

// ─── Run Helper ───────────────────────────────────────────────────────────────

export type EsgGraphInput = {
  companyId: string;
  companyName: string;
  reportingYear: number;
  industryGroup: string;
  primerInputs: GraphState["primerInputs"];
};

export async function runEsgEvaluation(
  input: EsgGraphInput
): Promise<typeof GraphStateAnnotation.State> {
  console.log(`\n${"=".repeat(60)}`);
  console.log(`ESG Evaluation: ${input.companyId} (${input.reportingYear})`);
  console.log(`Primers: ${Object.keys(input.primerInputs).join(", ")}`);
  console.log(`${"=".repeat(60)}\n`);

  const result = await esgGraph.invoke({
    companyId: input.companyId,
    companyName: input.companyName,
    reportingYear: input.reportingYear,
    industryGroup: input.industryGroup,
    primerInputs: input.primerInputs,
    validationResults: {},
    scoredResults: {},
    errors: [],
    persisted: false,
  });

  console.log(`\n${"=".repeat(60)}`);
  console.log(`Evaluation complete. Persisted: ${result.persisted}`);
  if (result.errors.length > 0) {
    console.warn("Errors:", result.errors);
  }
  for (const [code, scored] of Object.entries(result.scoredResults)) {
    if (scored) {
      console.log(`  ${code}: score=${scored.scoreValue}/100 (p${scored.percentileRank})`);
    }
  }
  console.log(`${"=".repeat(60)}\n`);

  return result;
}
