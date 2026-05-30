import { eq, and } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { db, schema } from "../../db/index.js";
import type { GraphState, ScoredResult } from "../../types/index.js";

/**
 * Persistence Node: Writes all scored primer results to the database.
 * Runs after all agent nodes have completed.
 * Upserts scores and creates agent traces.
 */
export async function persistenceNode(
  state: GraphState
): Promise<Partial<GraphState>> {
  const { companies, primers, primerData, scores, agentTraces } = schema;

  try {
    // 1. Ensure company exists
    let company = (
      await db
        .select()
        .from(companies)
        .where(eq(companies.ticker, state.companyId))
        .limit(1)
    )[0];

    if (!company) {
      const inserted = await db
        .insert(companies)
        .values({
          name: state.companyName,
          ticker: state.companyId,
          industryGroup: state.industryGroup,
        })
        .returning();
      company = inserted[0];
    }

    if (!company) throw new Error("Failed to create/find company");

    // 2. Persist each scored result
    const updatedResults = { ...state.scoredResults };

    for (const [primerCode, scored] of Object.entries(state.scoredResults) as [
      keyof typeof state.scoredResults,
      ScoredResult
    ][]) {
      if (!scored) continue;

      // Find primer
      const primer = (
        await db
          .select()
          .from(primers)
          .where(eq(primers.code, primerCode))
          .limit(1)
      )[0];

      if (!primer) {
        console.warn(`[Persistence] Primer ${primerCode} not found in DB — skipping`);
        continue;
      }

      // Create agent trace
      const startedAt = Date.now();
      const llmModel =
        (scored as ScoredResult & { _llmModel?: string })._llmModel ?? null;

      const traceInserted = await db
        .insert(agentTraces)
        .values({
          agentName: `${primerCode}-agent`,
          inputSnapshot: state.primerInputs[primerCode] ?? {},
          outputSnapshot: scored,
          executionDurationMs: Date.now() - startedAt,
          llmModelUsed: llmModel,
        })
        .returning();

      const trace = traceInserted[0];
      if (!trace) continue;

      // Upsert primer data
      const existingData = await db
        .select()
        .from(primerData)
        .where(
          and(
            eq(primerData.companyId, company.id),
            eq(primerData.primerId, primer.id),
            eq(primerData.reportingYear, state.reportingYear)
          )
        )
        .limit(1);

      let primerDataId: string;

      if (existingData.length > 0 && existingData[0]) {
        // Update existing record
        await db
          .update(primerData)
          .set({
            rawValue: state.primerInputs[primerCode] ?? {},
            normalizedValue: scored.metadata,
            confidenceScore: scored.confidenceScore ?? null,
            agentTraceId: trace.id,
            updatedAt: new Date(),
          })
          .where(eq(primerData.id, existingData[0].id));
        primerDataId = existingData[0].id;
      } else {
        const inserted = await db
          .insert(primerData)
          .values({
            companyId: company.id,
            primerId: primer.id,
            reportingYear: state.reportingYear,
            rawValue: state.primerInputs[primerCode] ?? {},
            normalizedValue: scored.metadata,
            confidenceScore: scored.confidenceScore ?? null,
            agentTraceId: trace.id,
            dataSource: (state.primerInputs[primerCode] as unknown as Record<string, unknown>)?.["data_source"]?.toString(),
          })
          .returning();
        primerDataId = inserted[0]?.id ?? uuidv4();
      }

      // Upsert score
      const existingScore = await db
        .select()
        .from(scores)
        .where(
          and(
            eq(scores.companyId, company.id),
            eq(scores.primerId, primer.id),
            eq(scores.reportingYear, state.reportingYear)
          )
        )
        .limit(1);

      if (existingScore.length > 0 && existingScore[0]) {
        await db
          .update(scores)
          .set({
            scoreValue: scored.scoreValue,
            percentileRank: scored.percentileRank,
            methodologyVersion: scored.methodologyVersion,
            computedAt: new Date(),
            metadata: scored.metadata,
          })
          .where(eq(scores.id, existingScore[0].id));
      } else {
        await db.insert(scores).values({
          companyId: company.id,
          primerId: primer.id,
          primerDataId,
          reportingYear: state.reportingYear,
          scoreValue: scored.scoreValue,
          percentileRank: scored.percentileRank,
          methodologyVersion: scored.methodologyVersion,
          metadata: scored.metadata,
        });
      }

      // Attach trace ID back to the result
      (updatedResults[primerCode] as ScoredResult).agentTraceId = trace.id;

      console.log(
        `[Persistence] Saved ${primerCode} score=${scored.scoreValue} for ${state.companyId}`
      );
    }

    return { scoredResults: updatedResults, persisted: true };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);
    console.error("[Persistence] Error:", message);
    return {
      errors: [...state.errors, `Persistence error: ${message}`],
      persisted: false,
    };
  }
}
