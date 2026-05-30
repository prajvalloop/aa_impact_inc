import { TRPCError } from "@trpc/server";
import { initTRPC } from "@trpc/server";
import { eq, and } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { z } from "zod";
import type { Context } from "../context.js";
import { schema } from "../../db/index.js";
import { runEsgEvaluation } from "../../agents/graph.js";
import {
  SubmitDataInputSchema,
  SubmitDataOutputSchema,
  GetScoreInputSchema,
  ListScoresInputSchema,
  GetAgentTraceInputSchema,
  ScoreSchema,
  AgentTraceSchema,
  ListScoresOutputSchema,
} from "../schemas/index.js";
import type { P001Input, P002Input, P003Input } from "../../types/index.js";

const t = initTRPC.context<Context>().create();
export const router = t.router;
export const publicProcedure = t.procedure;

export const primerRouter = router({

  // ───────────────────────────────────────────────────────────────────────────
  // @route   POST /trpc/primer.submitData
  // @body    { company_name, data: PrimerInput | PrimerInput[] }
  // @returns { job_id, status, message }
  // ───────────────────────────────────────────────────────────────────────────
  submitData: publicProcedure
    .input(SubmitDataInputSchema)
    .output(SubmitDataOutputSchema)
    .mutation(async ({ input, ctx }) => {
      const { companies, evaluationJobs } = schema;
      const jobId = uuidv4();

      // Normalise: single primer or array → always work with array
      const dataArray = Array.isArray(input.data) ? input.data : [input.data];
      const firstEntry = dataArray[0]!;

      // 1. Upsert company
      let company = (
        await ctx.db.select().from(companies)
          .where(eq(companies.ticker, firstEntry.company_id)).limit(1)
      )[0];

      if (!company) {
        const inserted = await ctx.db.insert(companies)
          .values({
            name: input.company_name,
            ticker: firstEntry.company_id,
            industryGroup: firstEntry.industry_group,
          })
          .returning();
        company = inserted[0];
      }

      if (!company) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Failed to create company record" });
      }

      // 2. Create job record
      const submittedCodes = dataArray.map((d) => d.primer_code).join(",");
      await ctx.db.insert(evaluationJobs).values({
        id: jobId,
        companyId: company.id,
        primerCode: submittedCodes,
        reportingYear: firstEntry.reporting_year,
        status: "processing",
        rawInput: dataArray,
      });

      // 3. Build primer inputs map
      const primerInputs: { "P-001"?: P001Input; "P-002"?: P002Input; "P-003"?: P003Input } = {};
      for (const entry of dataArray) {
        const { primer_code, ...rest } = entry;
        if (primer_code === "P-001") primerInputs["P-001"] = rest as P001Input;
        else if (primer_code === "P-002") primerInputs["P-002"] = rest as P002Input;
        else if (primer_code === "P-003") primerInputs["P-003"] = rest as P003Input;
      }

      // 4. Run LangGraph evaluation (P-001 ∥ P-002 ∥ P-003 in parallel)
      try {
        await runEsgEvaluation({
          companyId: firstEntry.company_id,
          companyName: input.company_name,
          reportingYear: firstEntry.reporting_year,
          industryGroup: firstEntry.industry_group,
          primerInputs,
        });

        await ctx.db.update(evaluationJobs)
          .set({ status: "completed", completedAt: new Date() })
          .where(eq(evaluationJobs.id, jobId));

        return {
          job_id: jobId,
          status: "completed" as const,
          message: `Evaluated [${submittedCodes}] for ${firstEntry.company_id}`,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await ctx.db.update(evaluationJobs)
          .set({ status: "failed", errorMessage: message })
          .where(eq(evaluationJobs.id, jobId));
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `Evaluation failed: ${message}` });
      }
    }),


  // ───────────────────────────────────────────────────────────────────────────
  // @route   GET /trpc/primer.getScore?input={"json":{"companyId":"AUR-2024","primerCode":"P-001","year":2024}}
  // @returns { scoreValue, percentileRank, metadata, agentTrace, ... }
  // ───────────────────────────────────────────────────────────────────────────
  getScore: publicProcedure
    .input(GetScoreInputSchema)
    .output(ScoreSchema)
    .query(async ({ input, ctx }) => {
      const { companies, primers, scores, agentTraces, primerData } = schema;

      // 1. Look up company
      const company = (
        await ctx.db.select().from(companies)
          .where(eq(companies.ticker, input.companyId)).limit(1)
      )[0];
      if (!company) throw new TRPCError({ code: "NOT_FOUND", message: `Company '${input.companyId}' not found` });

      // 2. Look up primer
      const primer = (
        await ctx.db.select().from(primers)
          .where(eq(primers.code, input.primerCode)).limit(1)
      )[0];
      if (!primer) throw new TRPCError({ code: "NOT_FOUND", message: `Primer '${input.primerCode}' not found` });

      // 3. Fetch score
      const score = (
        await ctx.db.select().from(scores)
          .where(and(eq(scores.companyId, company.id), eq(scores.primerId, primer.id), eq(scores.reportingYear, input.year)))
          .limit(1)
      )[0];
      if (!score) throw new TRPCError({ code: "NOT_FOUND", message: `No score for ${input.companyId} / ${input.primerCode} / ${input.year}` });

      // 4. Fetch agent trace (optional)
      let agentTrace: z.infer<typeof AgentTraceSchema> | undefined;
      if (score.primerDataId) {
        const pd = (await ctx.db.select().from(primerData).where(eq(primerData.id, score.primerDataId)).limit(1))[0];
        if (pd?.agentTraceId) {
          const trace = (await ctx.db.select().from(agentTraces).where(eq(agentTraces.id, pd.agentTraceId)).limit(1))[0];
          if (trace) {
            agentTrace = {
              id: trace.id,
              agentName: trace.agentName,
              inputSnapshot: trace.inputSnapshot,
              outputSnapshot: trace.outputSnapshot,
              executionDurationMs: trace.executionDurationMs,
              llmModelUsed: trace.llmModelUsed ?? null,
              createdAt: trace.createdAt,
            };
          }
        }
      }

      return {
        id: score.id,
        companyId: input.companyId,
        primerCode: primer.code,
        primerName: primer.name,
        category: primer.category,
        reportingYear: score.reportingYear,
        scoreValue: score.scoreValue,
        percentileRank: score.percentileRank ?? null,
        methodologyVersion: score.methodologyVersion,
        computedAt: score.computedAt,
        metadata: (score.metadata as Record<string, unknown>) ?? null,
        agentTrace,
      };
    }),


  // ───────────────────────────────────────────────────────────────────────────
  // @route   GET /trpc/primer.listScores?input={"json":{"companyId":"AUR-2024","year":2024}}
  // @returns { scores: [...], pillarAverages: { E, S, G, overall } }
  // ───────────────────────────────────────────────────────────────────────────
  listScores: publicProcedure
    .input(ListScoresInputSchema)
    .output(ListScoresOutputSchema)
    .query(async ({ input, ctx }) => {
      const { companies, primers, scores } = schema;

      // 1. Look up company
      const company = (
        await ctx.db.select().from(companies)
          .where(eq(companies.ticker, input.companyId)).limit(1)
      )[0];
      if (!company) throw new TRPCError({ code: "NOT_FOUND", message: `Company '${input.companyId}' not found` });

      // 2. Fetch all scores joined with primer definitions
      const rows = await ctx.db
        .select({ score: scores, primer: primers })
        .from(scores)
        .innerJoin(primers, eq(scores.primerId, primers.id))
        .where(and(eq(scores.companyId, company.id), eq(scores.reportingYear, input.year)));

      const scoreList = rows.map(({ score, primer }) => ({
        id: score.id,
        companyId: input.companyId,
        primerCode: primer.code,
        primerName: primer.name,
        category: primer.category,
        reportingYear: score.reportingYear,
        scoreValue: score.scoreValue,
        percentileRank: score.percentileRank ?? null,
        methodologyVersion: score.methodologyVersion,
        computedAt: score.computedAt,
        metadata: (score.metadata as Record<string, unknown>) ?? null,
      }));

      // 3. Compute E / S / G pillar averages
      const groups: Record<string, number[]> = { E: [], S: [], G: [] };
      for (const s of scoreList) groups[s.category]?.push(s.scoreValue);

      const avg = (arr: number[]) =>
        arr.length === 0 ? null
          : Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10;

      return {
        companyId: input.companyId,
        year: input.year,
        scores: scoreList,
        pillarAverages: {
          E: avg(groups["E"] ?? []),
          S: avg(groups["S"] ?? []),
          G: avg(groups["G"] ?? []),
          overall: avg(scoreList.map((s) => s.scoreValue)),
        },
      };
    }),


  // ───────────────────────────────────────────────────────────────────────────
  // @route   GET /trpc/primer.getAgentTrace?input={"json":{"traceId":"<uuid>"}}
  // @returns { agentName, inputSnapshot, outputSnapshot, executionDurationMs, ... }
  // ───────────────────────────────────────────────────────────────────────────
  getAgentTrace: publicProcedure
    .input(GetAgentTraceInputSchema)
    .output(AgentTraceSchema)
    .query(async ({ input, ctx }) => {
      const { agentTraces } = schema;

      const trace = (
        await ctx.db.select().from(agentTraces)
          .where(eq(agentTraces.id, input.traceId)).limit(1)
      )[0];
      if (!trace) throw new TRPCError({ code: "NOT_FOUND", message: `Trace '${input.traceId}' not found` });

      return {
        id: trace.id,
        agentName: trace.agentName,
        inputSnapshot: trace.inputSnapshot,
        outputSnapshot: trace.outputSnapshot,
        executionDurationMs: trace.executionDurationMs,
        llmModelUsed: trace.llmModelUsed ?? null,
        createdAt: trace.createdAt,
      };
    }),

});

export type PrimerRouter = typeof primerRouter;
