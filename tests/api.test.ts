import { describe, it, expect, vi, beforeEach } from "vitest";
import { TRPCError } from "@trpc/server";
import {
  P001InputSchema,
  P002InputSchema,
  P003InputSchema,
  SubmitDataInputSchema,
  GetScoreInputSchema,
  ListScoresInputSchema,
  GetAgentTraceInputSchema,
} from "../src/api/schemas/index.js";

// ─── Zod Schema Validation Tests ──────────────────────────────────────────────

describe("API Schemas — Zod Validation", () => {
  describe("P001InputSchema", () => {
    it("accepts valid P-001 data", () => {
      const result = P001InputSchema.safeParse({
        primer_code: "P-001",
        company_id: "AUR-2024",
        reporting_year: 2024,
        scope_1_co2_tonnes: 124500,
        revenue_usd_millions: 2840,
        methodology: "GHG Protocol Corporate Standard",
        assurance_level: "limited",
        industry_group: "oil_gas_integrated",
      });
      expect(result.success).toBe(true);
    });

    it("rejects negative scope_1_co2_tonnes", () => {
      const result = P001InputSchema.safeParse({
        primer_code: "P-001",
        company_id: "AUR-2024",
        reporting_year: 2024,
        scope_1_co2_tonnes: -100,
        revenue_usd_millions: 2840,
        methodology: "GHG Protocol",
        industry_group: "oil_gas_integrated",
      });
      expect(result.success).toBe(false);
    });

    it("rejects missing required fields", () => {
      const result = P001InputSchema.safeParse({
        primer_code: "P-001",
        company_id: "AUR-2024",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("P002InputSchema", () => {
    it("accepts valid P-002 data", () => {
      const result = P002InputSchema.safeParse({
        primer_code: "P-002",
        company_id: "AUR-2024",
        reporting_year: 2024,
        board_size: 11,
        female_directors: 3,
        industry_group: "oil_gas_integrated",
      });
      expect(result.success).toBe(true);
    });

    it("rejects board_size below 3", () => {
      const result = P002InputSchema.safeParse({
        primer_code: "P-002",
        company_id: "AUR-2024",
        reporting_year: 2024,
        board_size: 2,
        female_directors: 1,
        industry_group: "oil_gas_integrated",
      });
      expect(result.success).toBe(false);
    });

    it("rejects board_size above 25", () => {
      const result = P002InputSchema.safeParse({
        primer_code: "P-002",
        company_id: "AUR-2024",
        reporting_year: 2024,
        board_size: 26,
        female_directors: 5,
        industry_group: "oil_gas_integrated",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("P003InputSchema", () => {
    it("accepts valid P-003 data", () => {
      const result = P003InputSchema.safeParse({
        primer_code: "P-003",
        company_id: "AUR-2024",
        reporting_year: 2024,
        supplier_count: 147,
        audited_suppliers: 23,
        suppliers_with_code_of_conduct: 89,
        documented_human_rights_policy: true,
        grievance_mechanism_exists: false,
        incident_count_12mo: 2,
        industry_group: "oil_gas_integrated",
      });
      expect(result.success).toBe(true);
    });

    it("rejects non-boolean for documented_human_rights_policy", () => {
      const result = P003InputSchema.safeParse({
        primer_code: "P-003",
        company_id: "AUR-2024",
        reporting_year: 2024,
        supplier_count: 147,
        audited_suppliers: 23,
        suppliers_with_code_of_conduct: 89,
        documented_human_rights_policy: "yes", // invalid
        grievance_mechanism_exists: false,
        incident_count_12mo: 2,
        industry_group: "oil_gas_integrated",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("SubmitDataInputSchema", () => {
    it("accepts a valid discriminated union input", () => {
      const result = SubmitDataInputSchema.safeParse({
        company_name: "Aurora Energy",
        data: {
          primer_code: "P-001",
          company_id: "AUR-2024",
          reporting_year: 2024,
          scope_1_co2_tonnes: 124500,
          revenue_usd_millions: 2840,
          methodology: "GHG Protocol Corporate Standard",
          industry_group: "oil_gas_integrated",
        },
      });
      expect(result.success).toBe(true);
    });

    it("rejects unknown primer_code", () => {
      const result = SubmitDataInputSchema.safeParse({
        company_name: "Aurora Energy",
        data: {
          primer_code: "P-999",
          company_id: "AUR-2024",
          reporting_year: 2024,
        },
      });
      expect(result.success).toBe(false);
    });
  });

  describe("GetScoreInputSchema", () => {
    it("accepts valid input", () => {
      const result = GetScoreInputSchema.safeParse({
        companyId: "AUR-2024",
        primerCode: "P-001",
        year: 2024,
      });
      expect(result.success).toBe(true);
    });

    it("rejects invalid primerCode", () => {
      const result = GetScoreInputSchema.safeParse({
        companyId: "AUR-2024",
        primerCode: "P-999",
        year: 2024,
      });
      expect(result.success).toBe(false);
    });
  });

  describe("GetAgentTraceInputSchema", () => {
    it("accepts a valid UUID", () => {
      const result = GetAgentTraceInputSchema.safeParse({
        traceId: "123e4567-e89b-12d3-a456-426614174000",
      });
      expect(result.success).toBe(true);
    });

    it("rejects a non-UUID string", () => {
      const result = GetAgentTraceInputSchema.safeParse({
        traceId: "not-a-uuid",
      });
      expect(result.success).toBe(false);
    });
  });
});

// ─── tRPC Error Types ─────────────────────────────────────────────────────────

describe("tRPC Error Code Semantics", () => {
  it("BAD_REQUEST error has correct code", () => {
    const err = new TRPCError({ code: "BAD_REQUEST", message: "invalid input" });
    expect(err.code).toBe("BAD_REQUEST");
  });

  it("NOT_FOUND error has correct code", () => {
    const err = new TRPCError({ code: "NOT_FOUND", message: "not found" });
    expect(err.code).toBe("NOT_FOUND");
  });

  it("INTERNAL_SERVER_ERROR error has correct code", () => {
    const err = new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "oops" });
    expect(err.code).toBe("INTERNAL_SERVER_ERROR");
  });
});
