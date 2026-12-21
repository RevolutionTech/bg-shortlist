import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { createDatabase } from "./client";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));
const fixtureSchemaFile = new URL("../../../fixtures/schema.sql", import.meta.url);
const fixtureDataFile = new URL("../../../fixtures/data.sql", import.meta.url);

// Schemas that belong to other repositories are here too, because setup creates them from
// fixtures/schema.sql and must be able to start over.
const SCHEMAS_TO_RESET = [
  "bgg",
  "where_to_play",
  "bg_shortlist",
  "bg_shortlist_api",
  "bg_shortlist_migrations",
];

export function assertLocalDatabaseUrl(databaseUrl: string) {
  const { hostname } = new URL(databaseUrl);
  if (!LOCAL_HOSTS.has(hostname)) {
    throw new Error(
      `Refusing to set up the database at "${hostname}". Setup only runs on localhost, because it deletes data.`,
    );
  }
}

function databaseNameOf(databaseUrl: string) {
  const name = decodeURIComponent(new URL(databaseUrl).pathname.slice(1));
  if (!/^[a-z][a-z0-9_]*$/.test(name)) {
    throw new Error(`Unsupported database name "${name}".`);
  }
  return name;
}

async function createDatabaseIfMissing(databaseUrl: string, { recreate }: { recreate: boolean }) {
  const name = databaseNameOf(databaseUrl);
  const adminUrl = new URL(databaseUrl);
  adminUrl.pathname = "/postgres";
  const admin = postgres(adminUrl.toString(), { max: 1, onnotice: () => {} });
  try {
    if (recreate) {
      await admin.unsafe(`drop database if exists ${name} with (force)`);
    }
    const [existing] = await admin`select 1 from pg_database where datname = ${name}`;
    if (!existing) await admin.unsafe(`create database ${name}`);
  } finally {
    await admin.end();
  }
}

/**
 * Builds a database that looks like production: the fixture schema that stands in for the
 * where-to-play migrations, this app's migrations, and the fixture data.
 *
 * With `recreate`, the database is dropped and created again. Without it, the setup only
 * replaces the schemas it owns, so it also works on the `postgres` database where Supabase
 * Auth keeps its tables. Run it on localhost only.
 */
export async function setUpLocalDatabase(databaseUrl: string, { recreate }: { recreate: boolean }) {
  assertLocalDatabaseUrl(databaseUrl);
  if (databaseNameOf(databaseUrl) !== "postgres") {
    await createDatabaseIfMissing(databaseUrl, { recreate });
  } else if (recreate) {
    throw new Error("Cannot re-create the postgres database. It holds Supabase Auth.");
  }

  const raw = postgres(databaseUrl, { max: 1, onnotice: () => {} });
  try {
    await raw.unsafe(`drop schema if exists ${SCHEMAS_TO_RESET.join(", ")} cascade`);
    await raw.unsafe("create schema if not exists extensions");
    await raw.unsafe(readFileSync(fixtureSchemaFile, "utf8"));
  } finally {
    await raw.end();
  }

  const db = createDatabase(databaseUrl);
  try {
    await migrate(db, {
      migrationsFolder,
      migrationsSchema: "bg_shortlist_migrations",
      migrationsTable: "__drizzle_migrations",
    });
    await db.$client.unsafe(readFileSync(fixtureDataFile, "utf8"));
  } finally {
    await db.$client.end();
  }
}
