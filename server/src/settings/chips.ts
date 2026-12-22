import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Transaction } from "../db/roles";
import { CRITERION_NAMES, type CriterionName } from "../filters/definition";

export const MAX_CHIPS = CRITERION_NAMES.length;

export const chipCriteriaSchema = z
  .array(z.enum(CRITERION_NAMES as [CriterionName, ...CriterionName[]]))
  .max(MAX_CHIPS)
  .refine((criteria) => new Set(criteria).size === criteria.length, {
    message: "Each criterion can have only one chip.",
  });

export async function readChipCriteria(transaction: Transaction): Promise<CriterionName[]> {
  const [row] = await transaction.execute<{ chip_criteria: unknown }>(
    sql`select chip_criteria from bg_shortlist.settings`,
  );
  // A name that no criterion has any more is dropped, so an old setting cannot break the page.
  const stored = Array.isArray(row?.chip_criteria) ? row.chip_criteria : [];
  return stored.filter((name): name is CriterionName =>
    CRITERION_NAMES.includes(name as CriterionName),
  );
}

export async function writeChipCriteria(transaction: Transaction, criteria: CriterionName[]) {
  await transaction.execute(
    sql`update bg_shortlist.settings set chip_criteria = ${JSON.stringify(criteria)}::jsonb`,
  );
}
