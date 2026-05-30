import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import postgres from "postgres";
import * as dotenv from "dotenv";
import * as schema from "./schema.js";

dotenv.config();

const connectionString =
  process.env["DATABASE_URL"] ??
  "postgresql://postgres:password@localhost:5432/aurora_esg";

// Connection pool for production use
const sql = postgres(connectionString, {
  max: 10,
  idle_timeout: 20,
  connect_timeout: 30,
});

export const db = drizzle(sql, { schema });

export type Database = typeof db;

// Seed the primers table with the three ESG primers if they don't exist
export async function seedPrimers(): Promise<void> {
  const { primers } = schema;

  const primerDefs = [
    {
      code: "P-001",
      name: "Scope 1 CO2 Emissions",
      category: "E" as const,
      dataType: "quantitative" as const,
      validationRules: {
        required_fields: [
          "scope_1_co2_tonnes",
          "revenue_usd_millions",
          "methodology",
          "industry_group",
        ],
        numeric_ranges: {
          scope_1_co2_tonnes: { min: 0, max: 100_000_000 },
          revenue_usd_millions: { min: 0.01 },
        },
        constraints: ["scope_1_co2_tonnes must be a positive number"],
      },
    },
    {
      code: "P-002",
      name: "Board Gender Diversity",
      category: "G" as const,
      dataType: "quantitative" as const,
      validationRules: {
        required_fields: [
          "board_size",
          "female_directors",
          "industry_group",
        ],
        numeric_ranges: {
          board_size: { min: 3, max: 25 },
          female_directors: { min: 0 },
        },
        constraints: [
          "female_directors must be <= board_size",
          "board_size must be between 3 and 25",
        ],
      },
    },
    {
      code: "P-003",
      name: "Supply Chain Labor Risk",
      category: "S" as const,
      dataType: "hybrid" as const,
      validationRules: {
        required_fields: [
          "supplier_count",
          "audited_suppliers",
          "suppliers_with_code_of_conduct",
          "documented_human_rights_policy",
          "grievance_mechanism_exists",
          "incident_count_12mo",
          "industry_group",
        ],
        numeric_ranges: {
          supplier_count: { min: 0 },
          audited_suppliers: { min: 0 },
          suppliers_with_code_of_conduct: { min: 0 },
          incident_count_12mo: { min: 0 },
        },
        constraints: [
          "audited_suppliers must be <= supplier_count",
          "suppliers_with_code_of_conduct must be <= supplier_count",
        ],
      },
    },
  ];

  for (const primer of primerDefs) {
    const existing = await db
      .select()
      .from(primers)
      .where(eq(primers.code, primer.code))
      .limit(1);

    if (existing.length === 0) {
      await db.insert(primers).values(primer);
      console.log(`Seeded primer ${primer.code}`);
    }
  }
}

export { schema };
