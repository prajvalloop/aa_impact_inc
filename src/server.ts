import * as dotenv from "dotenv";
dotenv.config();

import express from "express";
import cors from "cors";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { router, primerRouter } from "./api/routers/primer.js";
import { createContext } from "./api/context.js";
import { seedPrimers } from "./db/index.js";

// ─── App Router ───────────────────────────────────────────────────────────────

export const appRouter = router({
  primer: primerRouter,
});

export type AppRouter = typeof appRouter;

// ─── Express Server ───────────────────────────────────────────────────────────

async function main() {
  try {
    await seedPrimers();
  } catch (err) {
    console.warn("Could not seed primers:", err instanceof Error ? err.message : err);
  }

  const app = express();
  app.use(cors());
  app.use(express.json());

  // Health check
  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "aurora-esg-eval", version: "1.0.0" });
  });

  // tRPC middleware — handles all /trpc/* routes
  app.use(
    "/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
      onError: ({ path, error }) => {
        console.error(`tRPC error on ${path ?? "unknown"}:`, error.message);
      },
    })
  );

  const PORT = parseInt(process.env["PORT"] ?? "3000", 10);
  app.listen(PORT, () => {
    console.log(`\n🌿 Aurora ESG API running on http://localhost:${PORT}`);
    console.log(`   POST http://localhost:${PORT}/trpc/primer.submitData`);
    console.log(`   GET  http://localhost:${PORT}/trpc/primer.getScore`);
    console.log(`   GET  http://localhost:${PORT}/trpc/primer.listScores`);
    console.log(`   GET  http://localhost:${PORT}/trpc/primer.getAgentTrace`);
    console.log(`   GET  http://localhost:${PORT}/health\n`);
  });
}

main().catch((err) => {
  console.error("Fatal startup error:", err);
  process.exit(1);
});
