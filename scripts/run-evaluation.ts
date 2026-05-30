#!/usr/bin/env tsx
/**
 * CLI script: Runs the full Aurora Energy ESG evaluation end-to-end and prints results.
 *
 * Usage:
 *   npm run evaluate
 *   USE_MOCK_LLM=true npm run evaluate
 */
import * as dotenv from "dotenv";
dotenv.config();

import { runEsgEvaluation } from "../src/agents/graph.js";
import { seedPrimers } from "../src/db/index.js";
import type { ScoredResult } from "../src/types/index.js";

// ─── Aurora Energy Sample Data (from case study) ─────────────────────────────

const AURORA_EVALUATION = {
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
      assurance_level: "limited" as const,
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
      data_source: "Aurora Energy Proxy Circular 2024",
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
} as const;

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log("\n" + "▓".repeat(60));
  console.log("  A² Intelligence — ESG Evaluation CLI");
  console.log("  Client: Aurora Energy | Cycle: 2024");
  console.log("▓".repeat(60) + "\n");

  // Seed canonical primers
  try {
    await seedPrimers();
  } catch {
    console.warn(
      "⚠  Could not seed primers (no DB connection). Results will NOT be persisted."
    );
  }

  const startTime = Date.now();
  const state = await runEsgEvaluation(AURORA_EVALUATION);
  const totalMs = Date.now() - startTime;

  // ─── Print Results ──────────────────────────────────────────────────────────

  console.log("\n" + "═".repeat(60));
  console.log("  ESG EVALUATION RESULTS — AURORA ENERGY (2024)");
  console.log("═".repeat(60));

  const primerMeta: Record<string, { category: string; description: string }> = {
    "P-001": { category: "Environmental (E)", description: "Scope 1 CO2 Emissions" },
    "P-002": { category: "Governance (G)", description: "Board Gender Diversity" },
    "P-003": { category: "Social (S)", description: "Supply Chain Labor Risk" },
  };

  let totalScore = 0;
  let scoredCount = 0;
  const pillarScores: Record<string, number[]> = { E: [], G: [], S: [] };

  for (const [code, result] of Object.entries(state.scoredResults) as [string, ScoredResult][]) {
    if (!result) continue;

    const meta = primerMeta[code] ?? { category: "Unknown", description: code };
    const pillar = meta.category[0] ?? "?";

    console.log(`\n  ┌─ ${code}: ${meta.description}`);
    console.log(`  │  Category:    ${meta.category}`);
    console.log(`  │  Score:       ${result.scoreValue}/100`);
    console.log(`  │  Percentile:  ${result.percentileRank}th`);
    console.log(`  │  Confidence:  ${((result.confidenceScore ?? 0) * 100).toFixed(0)}%`);
    console.log(`  │  Methodology: v${result.methodologyVersion}`);

    // Print key metadata
    if (code === "P-001") {
      const m = result.metadata as Record<string, unknown>;
      console.log(`  │  Intensity:   ${m["intensity_tco2_per_m_revenue"]} tCO2/$M (peer avg: ${m["peer_avg_intensity"]})`);
    } else if (code === "P-002") {
      const m = result.metadata as Record<string, unknown>;
      const ratio = ((m["diversity_ratio"] as number) * 100).toFixed(1);
      const benchmark = ((m["tsx60_benchmark"] as number) * 100).toFixed(1);
      console.log(`  │  Diversity:   ${ratio}% female (TSX60 avg: ${benchmark}%)`);
    } else if (code === "P-003") {
      const m = result.metadata as Record<string, unknown>;
      const llm = m["llm_assessment"] as { overall_risk_level?: string } | undefined;
      const auditPct = ((m["audit_coverage_ratio"] as number) * 100).toFixed(1);
      console.log(`  │  Audit cov.:  ${auditPct}%`);
      if (llm?.overall_risk_level) {
        console.log(`  │  LLM risk:    ${llm.overall_risk_level.toUpperCase()}`);
      }
    }

    console.log(`  └──────────────────────────────────`);

    totalScore += result.scoreValue;
    scoredCount++;
    pillarScores[pillar]?.push(result.scoreValue);
  }

  // ─── Summary ────────────────────────────────────────────────────────────────

  console.log("\n" + "─".repeat(60));
  console.log("  PILLAR AVERAGES");
  console.log("─".repeat(60));

  for (const [pillar, scores] of Object.entries(pillarScores)) {
    if (scores.length > 0) {
      const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
      console.log(`  ${pillar}  →  ${avg.toFixed(1)}/100`);
    }
  }

  if (scoredCount > 0) {
    console.log(`\n  Overall avg:  ${(totalScore / scoredCount).toFixed(1)}/100`);
  }

  if (state.errors.length > 0) {
    console.log("\n⚠  Errors encountered:");
    state.errors.forEach((e) => console.log(`   - ${e}`));
  }

  console.log(`\n  Persisted to DB: ${state.persisted ? "✓ Yes" : "✗ No (DB unavailable)"}`);
  console.log(`  Total time:      ${totalMs}ms`);
  console.log("\n" + "▓".repeat(60) + "\n");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
