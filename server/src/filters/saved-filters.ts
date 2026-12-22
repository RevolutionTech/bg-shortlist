import { asc, desc, eq, sql } from "drizzle-orm";
import { postgresErrorOf, UNIQUE_VIOLATION } from "../db/postgres-error";
import type { Transaction } from "../db/roles";
import { filterReferences, savedFilters } from "../db/schema";
import type { FilterDefinition } from "./definition";
import { referenceCycle, unknownFilter } from "./errors";
import { collectReferencedFilterIds } from "./resolve-references";

const NAME_INDEX = "saved_filters_name_unique";
const MAX_NAME_LENGTH = 100;

export class NameTakenError extends Error {
  constructor() {
    super("name_taken");
  }
}

export type SavedFilterSummary = {
  id: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
  definitionUpdatedAt: Date;
  isFavourite: boolean;
};
export type SavedFilter = SavedFilterSummary & { definition: FilterDefinition };

export type FilterUsages = {
  filters: { id: string; name: string }[];
  shortlists: { id: string; name: string; phase: "draft" | "open" }[];
};

const summaryColumns = {
  id: savedFilters.id,
  name: savedFilters.name,
  createdAt: savedFilters.createdAt,
  updatedAt: savedFilters.updatedAt,
  definitionUpdatedAt: savedFilters.definitionUpdatedAt,
  isFavourite: savedFilters.isFavourite,
};
const fullColumns = { ...summaryColumns, definition: savedFilters.definition };

const asSavedFilter = (row: Omit<SavedFilter, "definition"> & { definition: unknown }) =>
  row as SavedFilter;

// Saves must not run at the same time. Two saves can each look fine alone and together close a
// reference cycle.
async function lockFilterSaves(transaction: Transaction) {
  await transaction.execute(
    sql`select pg_advisory_xact_lock(hashtext('bg_shortlist.filter_references'))`,
  );
}

const uuidValues = (ids: string[]) =>
  sql.join(
    ids.map((id) => sql`(${id}::uuid)`),
    sql`, `,
  );

async function failOnNameConflict<Result>(work: () => Promise<Result>) {
  try {
    return await work();
  } catch (error) {
    const { code, constraint_name } = postgresErrorOf(error);
    if (code === UNIQUE_VIOLATION && constraint_name === NAME_INDEX) throw new NameTakenError();
    throw error;
  }
}

/**
 * Makes the rows of `filter_references` for one filter match its definition. Refuses a
 * reference to a missing filter and a reference that closes a cycle. Callers must hold the lock
 * from `lockFilterSaves`.
 */
async function replaceReferences(
  transaction: Transaction,
  filterId: string,
  definition: FilterDefinition,
) {
  const referencedIds = collectReferencedFilterIds(definition);

  if (referencedIds.length > 0) {
    const found = await transaction
      .select({ id: savedFilters.id })
      .from(savedFilters)
      .where(
        sql`${savedFilters.id} in (select id from (values ${uuidValues(referencedIds)}) as v(id))`,
      );
    const missing = referencedIds.filter((id) => !found.some((row) => row.id === id));
    if (missing.length > 0) throw unknownFilter(missing);

    // Walks the saved references from the new ones. The filter's own old rows are skipped,
    // because they are about to be replaced.
    const [cycle] = await transaction.execute<{ path: string[] }>(sql`
      with recursive walk(filter_id, path) as (
        select v.id, array[${filterId}::uuid, v.id]
        from (values ${uuidValues(referencedIds)}) as v(id)
        union all
        select fr.referenced_filter_id, walk.path || fr.referenced_filter_id
        from walk
        join bg_shortlist.filter_references fr on fr.filter_id = walk.filter_id
        where walk.filter_id <> ${filterId}::uuid and cardinality(walk.path) < 100
      )
      select path::text[] as path from walk where filter_id = ${filterId}::uuid limit 1
    `);
    if (cycle) throw referenceCycle(cycle.path);
  }

  await transaction.delete(filterReferences).where(eq(filterReferences.filterId, filterId));
  if (referencedIds.length > 0) {
    await transaction
      .insert(filterReferences)
      .values(referencedIds.map((referencedFilterId) => ({ filterId, referencedFilterId })));
  }
}

export async function listSavedFilters(transaction: Transaction): Promise<SavedFilterSummary[]> {
  return transaction
    .select(summaryColumns)
    .from(savedFilters)
    .orderBy(desc(savedFilters.isFavourite), asc(savedFilters.name), asc(savedFilters.id));
}

export async function getSavedFilter(transaction: Transaction, id: string) {
  const [row] = await transaction
    .select(fullColumns)
    .from(savedFilters)
    .where(eq(savedFilters.id, id));
  return row ? asSavedFilter(row) : null;
}

async function insertFilter(
  transaction: Transaction,
  input: { name: string; definition: FilterDefinition },
) {
  const [row] = await failOnNameConflict(() =>
    transaction.insert(savedFilters).values(input).returning(fullColumns),
  );
  if (!row) throw new Error("The insert returned no row.");
  await replaceReferences(transaction, row.id, input.definition);
  return asSavedFilter(row);
}

export async function createSavedFilter(
  transaction: Transaction,
  input: { name: string; definition: FilterDefinition },
) {
  await lockFilterSaves(transaction);
  return insertFilter(transaction, input);
}

export async function updateSavedFilter(
  transaction: Transaction,
  id: string,
  changes: { name?: string; definition?: FilterDefinition },
) {
  await lockFilterSaves(transaction);
  const [row] = await failOnNameConflict(() =>
    transaction
      .update(savedFilters)
      .set(changes)
      .where(eq(savedFilters.id, id))
      .returning(fullColumns),
  );
  if (!row) return null;
  if (changes.definition) await replaceReferences(transaction, id, changes.definition);
  return asSavedFilter(row);
}

export async function setSavedFilterFavourite(
  transaction: Transaction,
  id: string,
  isFavourite: boolean,
) {
  const [row] = await transaction
    .update(savedFilters)
    .set({ isFavourite })
    .where(eq(savedFilters.id, id))
    .returning(fullColumns);
  return row ? asSavedFilter(row) : null;
}

function copyName(name: string, takenNames: Set<string>) {
  const normalize = (text: string) => text.trim().toLowerCase();
  for (let copyNumber = 1; ; copyNumber += 1) {
    const suffix = copyNumber === 1 ? " (copy)" : ` (copy ${copyNumber})`;
    const base = [...name.trim()]
      .slice(0, MAX_NAME_LENGTH - suffix.length)
      .join("")
      .trimEnd();
    if (!takenNames.has(normalize(base + suffix))) return base + suffix;
  }
}

export async function duplicateSavedFilter(transaction: Transaction, id: string) {
  await lockFilterSaves(transaction);
  const source = await getSavedFilter(transaction, id);
  if (!source) return null;
  const names = await transaction.select({ name: savedFilters.name }).from(savedFilters);
  const takenNames = new Set(names.map((row) => row.name.trim().toLowerCase()));
  return insertFilter(transaction, {
    name: copyName(source.name, takenNames),
    definition: source.definition,
  });
}

export async function findUsages(transaction: Transaction, id: string): Promise<FilterUsages> {
  const filters = await transaction
    .select({ id: savedFilters.id, name: savedFilters.name })
    .from(filterReferences)
    .innerJoin(savedFilters, eq(savedFilters.id, filterReferences.filterId))
    .where(eq(filterReferences.referencedFilterId, id))
    .orderBy(desc(savedFilters.isFavourite), asc(savedFilters.name), asc(savedFilters.id));

  // Past shortlists keep their own copy of the filter, so they do not count.
  const shortlists = await transaction.execute<{
    id: string;
    name: string;
    phase: "draft" | "open";
  }>(sql`
    select s.id, s.name, phase
    from bg_shortlist.shortlists s,
      lateral (select bg_shortlist.shortlist_phase(s.status, s.end_date) as phase) p
    where s.source_filter_id = ${id}::uuid and phase in ('draft', 'open')
    order by s.name, s.id
  `);
  return { filters, shortlists: [...shortlists] };
}

export async function deleteSavedFilter(transaction: Transaction, id: string) {
  await lockFilterSaves(transaction);
  const [existing] = await transaction
    .select({ id: savedFilters.id })
    .from(savedFilters)
    .where(eq(savedFilters.id, id));
  if (!existing) return { outcome: "not_found" as const };

  const usages = await findUsages(transaction, id);
  if (usages.filters.length > 0 || usages.shortlists.length > 0) {
    return { outcome: "in_use" as const, usages };
  }
  await transaction.delete(savedFilters).where(eq(savedFilters.id, id));
  return { outcome: "deleted" as const };
}
