import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  integer,
  jsonb,
  pgPolicy,
  pgRole,
  pgSchema,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { PARTICIPANT_COLORS } from "./palette";

// Only the tables of this app belong in this file. Drizzle must never generate changes for the
// bgg and where_to_play schemas, because other repositories own them.
export const bgShortlist = pgSchema("bg_shortlist");

// Not `authenticated`: every user of the shared Supabase project gets that role.
const organizerRole = pgRole("bg_shortlist_organizer").existing();

const allowOrganizer = (tableName: string) =>
  pgPolicy(`${tableName}_all_organizer`, {
    for: "all",
    to: organizerRole,
    using: sql`true`,
    withCheck: sql`true`,
  });

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const shortlistStatus = bgShortlist.enum("shortlist_status", ["draft", "open"]);
export const gameSource = bgShortlist.enum("game_source", ["filter", "organizer"]);

export const settings = bgShortlist
  .table(
    "settings",
    {
      id: boolean("id").primaryKey().default(true),
      sufficientVotes: integer("sufficient_votes").notNull().default(5),
      chipCriteria: jsonb("chip_criteria")
        .notNull()
        .default(sql`'["collectionStatus","recommendedPlayerCount","playingTime"]'::jsonb`),
      timeZone: text("time_zone").notNull().default("America/Los_Angeles"),
      // The BGG account whose collection, plays and tags the filters read.
      bggUsername: text("bgg_username").notNull().default("LucasConnors"),
    },
    (table) => [
      check("settings_single_row", sql`${table.id}`),
      check("settings_sufficient_votes_positive", sql`${table.sufficientVotes} >= 1`),
      allowOrganizer("settings"),
    ],
  )
  .enableRLS();

export const savedFilters = bgShortlist
  .table(
    "saved_filters",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      name: text("name").notNull(),
      definition: jsonb("definition").notNull(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
      definitionUpdatedAt: timestamp("definition_updated_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
      isFavourite: boolean("is_favourite").notNull().default(false),
    },
    (table) => [
      uniqueIndex("saved_filters_name_unique").on(sql`lower(btrim(${table.name}))`),
      check(
        "saved_filters_name_1_to_100",
        sql`char_length(btrim(${table.name})) between 1 and 100`,
      ),
      allowOrganizer("saved_filters"),
    ],
  )
  .enableRLS();

export const filterReferences = bgShortlist
  .table(
    "filter_references",
    {
      filterId: uuid("filter_id")
        .notNull()
        .references(() => savedFilters.id, { onDelete: "cascade" }),
      referencedFilterId: uuid("referenced_filter_id")
        .notNull()
        .references(() => savedFilters.id, { onDelete: "restrict" }),
    },
    (table) => [
      primaryKey({ columns: [table.filterId, table.referencedFilterId] }),
      allowOrganizer("filter_references"),
    ],
  )
  .enableRLS();

export const shortlists = bgShortlist
  .table(
    "shortlists",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      // 122 random bits. A person who has the token can see the shortlist.
      shareToken: text("share_token")
        .notNull()
        .unique()
        .default(sql`replace(gen_random_uuid()::text, '-', '')`),
      name: text("name").notNull(),
      startDate: date("start_date", { mode: "string" }).notNull(),
      endDate: date("end_date", { mode: "string" }).notNull(),
      location: text("location"),
      note: text("note"),
      status: shortlistStatus("status").notNull().default("draft"),
      // The app protects filters that Draft and Open shortlists use. The foreign key does not,
      // because Past shortlists must not block a filter delete.
      sourceFilterId: uuid("source_filter_id").references(() => savedFilters.id, {
        onDelete: "set null",
      }),
      filterDefinition: jsonb("filter_definition").notNull(),
      filterAppliedAt: timestamp("filter_applied_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (table) => [
      check(
        "shortlists_end_date_not_before_start_date",
        sql`${table.endDate} >= ${table.startDate}`,
      ),
      allowOrganizer("shortlists"),
    ],
  )
  .enableRLS();

export const shortlistGames = bgShortlist
  .table(
    "shortlist_games",
    {
      shortlistId: uuid("shortlist_id")
        .notNull()
        .references(() => shortlists.id, { onDelete: "cascade" }),
      // No foreign key: the bgg schema belongs to another repository.
      bggId: integer("bgg_id").notNull(),
      isActive: boolean("is_active").notNull().default(true),
      addedBy: gameSource("added_by").notNull(),
      // Who took the game out. Null while the game is active. An update from the filter never
      // brings back a game that the organizer removed.
      removedBy: gameSource("removed_by"),
      changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (table) => [
      primaryKey({ columns: [table.shortlistId, table.bggId] }),
      allowOrganizer("shortlist_games"),
    ],
  )
  .enableRLS();

const colorList = sql.raw(PARTICIPANT_COLORS.map((color) => `'${color}'`).join(", "));

export const participants = bgShortlist
  .table(
    "participants",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      shortlistId: uuid("shortlist_id")
        .notNull()
        .references(() => shortlists.id, { onDelete: "cascade" }),
      name: text("name").notNull(),
      color: text("color").notNull(),
      deviceToken: text("device_token").notNull(),
      createdAt: createdAt(),
    },
    (table) => [
      unique("participants_shortlist_device_unique").on(table.shortlistId, table.deviceToken),
      check(
        "participants_name_trimmed_1_to_40",
        sql`${table.name} = btrim(${table.name}) and char_length(${table.name}) between 1 and 40`,
      ),
      check("participants_color_in_palette", sql`${table.color} in (${colorList})`),
      allowOrganizer("participants"),
    ],
  )
  .enableRLS();

export const votes = bgShortlist
  .table(
    "votes",
    {
      participantId: uuid("participant_id")
        .notNull()
        .references(() => participants.id, { onDelete: "cascade" }),
      bggId: integer("bgg_id").notNull(),
      vote: smallint("vote").notNull(),
      createdAt: createdAt(),
    },
    (table) => [
      primaryKey({ columns: [table.participantId, table.bggId] }),
      check("votes_vote_is_up_or_down", sql`${table.vote} in (-1, 1)`),
      allowOrganizer("votes"),
    ],
  )
  .enableRLS();
