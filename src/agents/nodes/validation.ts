import type { GraphState, ValidationResult } from "../../types/index.js";

// ─── Validation Node ──────────────────────────────────────────────────────────

/**
 * Runs before any scoring agents.
 * Validates all primer inputs in the graph state and sets validationResults.
 */
export async function validationNode(
  state: GraphState
): Promise<Partial<GraphState>> {
  const validationResults: GraphState["validationResults"] = {};
  const errors: string[] = [...state.errors];

  if (state.primerInputs["P-001"]) {
    validationResults["P-001"] = validateP001(state.primerInputs["P-001"]);
  }

  if (state.primerInputs["P-002"]) {
    validationResults["P-002"] = validateP002(state.primerInputs["P-002"]);
  }

  if (state.primerInputs["P-003"]) {
    validationResults["P-003"] = validateP003(state.primerInputs["P-003"]);
  }

  // Collect validation failures as graph errors
  for (const [code, result] of Object.entries(validationResults)) {
    if (!result.isValid) {
      errors.push(`Validation failed for ${code}: ${result.errors.join("; ")}`);
    }
  }

  return { validationResults, errors };
}

// ─── Per-Primer Validators ────────────────────────────────────────────────────

function validateP001(input: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const data = input as Record<string, unknown>;

  // Required fields
  for (const field of [
    "scope_1_co2_tonnes",
    "revenue_usd_millions",
    "methodology",
    "industry_group",
  ]) {
    if (data[field] === undefined || data[field] === null) {
      errors.push(`Missing required field: ${field}`);
    }
  }

  // Numeric validation
  const co2 = Number(data["scope_1_co2_tonnes"]);
  if (isNaN(co2) || co2 <= 0) {
    errors.push("scope_1_co2_tonnes must be a positive number");
  } else if (co2 > 100_000_000) {
    errors.push("scope_1_co2_tonnes exceeds plausible maximum (100M tonnes)");
  }

  const revenue = Number(data["revenue_usd_millions"]);
  if (isNaN(revenue) || revenue <= 0) {
    errors.push("revenue_usd_millions must be a positive number");
  }

  // Intensity range check (warn if outside industry range)
  if (co2 > 0 && revenue > 0) {
    const intensity = co2 / revenue;
    if (intensity > 500) {
      warnings.push(
        `Intensity ${intensity.toFixed(1)} tCO2/$M seems unusually high for industry`
      );
    }
  }

  // Assurance level
  const assurance = String(data["assurance_level"] ?? "none");
  if (!["limited", "reasonable", "none"].includes(assurance)) {
    warnings.push(`Unrecognized assurance_level: ${assurance}`);
  }

  return { isValid: errors.length === 0, errors, warnings };
}

function validateP002(input: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const data = input as Record<string, unknown>;

  // Required fields
  for (const field of ["board_size", "female_directors", "industry_group"]) {
    if (data[field] === undefined || data[field] === null) {
      errors.push(`Missing required field: ${field}`);
    }
  }

  const boardSize = Number(data["board_size"]);
  const femaleDirectors = Number(data["female_directors"]);

  if (isNaN(boardSize) || !Number.isInteger(boardSize)) {
    errors.push("board_size must be an integer");
  } else if (boardSize < 3 || boardSize > 25) {
    errors.push("board_size must be between 3 and 25");
  }

  if (isNaN(femaleDirectors) || !Number.isInteger(femaleDirectors)) {
    errors.push("female_directors must be a non-negative integer");
  } else if (femaleDirectors < 0) {
    errors.push("female_directors cannot be negative");
  }

  if (!isNaN(boardSize) && !isNaN(femaleDirectors)) {
    if (femaleDirectors > boardSize) {
      errors.push("female_directors cannot exceed board_size");
    }
  }

  if (femaleDirectors === 0) {
    warnings.push("No female directors reported — verify data accuracy");
  }

  return { isValid: errors.length === 0, errors, warnings };
}

function validateP003(input: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const data = input as Record<string, unknown>;

  // Required fields
  for (const field of [
    "supplier_count",
    "audited_suppliers",
    "suppliers_with_code_of_conduct",
    "documented_human_rights_policy",
    "grievance_mechanism_exists",
    "incident_count_12mo",
    "industry_group",
  ]) {
    if (data[field] === undefined || data[field] === null) {
      errors.push(`Missing required field: ${field}`);
    }
  }

  const supplierCount = Number(data["supplier_count"]);
  const auditedSuppliers = Number(data["audited_suppliers"]);
  const cocSuppliers = Number(data["suppliers_with_code_of_conduct"]);
  const incidentCount = Number(data["incident_count_12mo"]);

  if (isNaN(supplierCount) || supplierCount < 0) {
    errors.push("supplier_count must be a non-negative number");
  }

  if (isNaN(auditedSuppliers) || auditedSuppliers < 0) {
    errors.push("audited_suppliers must be a non-negative number");
  } else if (!isNaN(supplierCount) && auditedSuppliers > supplierCount) {
    errors.push("audited_suppliers cannot exceed supplier_count");
  }

  if (isNaN(cocSuppliers) || cocSuppliers < 0) {
    errors.push("suppliers_with_code_of_conduct must be a non-negative number");
  } else if (!isNaN(supplierCount) && cocSuppliers > supplierCount) {
    errors.push("suppliers_with_code_of_conduct cannot exceed supplier_count");
  }

  if (isNaN(incidentCount) || incidentCount < 0) {
    errors.push("incident_count_12mo must be a non-negative number");
  }

  if (
    typeof data["documented_human_rights_policy"] !== "boolean" &&
    data["documented_human_rights_policy"] !== undefined
  ) {
    warnings.push(
      "documented_human_rights_policy should be a boolean — coercing"
    );
  }

  return { isValid: errors.length === 0, errors, warnings };
}
