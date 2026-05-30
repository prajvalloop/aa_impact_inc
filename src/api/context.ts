import type { inferAsyncReturnType } from "@trpc/server";
import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { db } from "../db/index.js";

/**
 * tRPC context — created per request.
 * Injects the database connection and request metadata.
 */
export async function createContext({ req, res }: CreateExpressContextOptions) {
  return {
    db,
    req,
    res,
  };
}

export type Context = inferAsyncReturnType<typeof createContext>;
