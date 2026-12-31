import type postgres from "postgres";

// A small seeded generator, so every run builds the same database.
function createRandom(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    integer: (minimum: number, maximum: number) =>
      minimum + Math.floor(next() * (maximum - minimum + 1)),
    chance: (probability: number) => next() < probability,
    pick: <Item>(items: readonly Item[]) => items[Math.floor(next() * items.length)] as Item,
  };
}

export const PERF_GAME_COUNT = 20_000;
export const PERF_FIRST_GAME_ID = 2_000_001;
const MECHANIC_COUNT = 200;
const FAMILY_COUNT = 500;
const CATEGORY_COUNT = 85;
const PUBLISHER_COUNT = 3_000;
const COLLECTION_COUNT = 30;
const COLLECTION_GAME_COUNT = 40_000;
const COLLECTION_ITEM_COUNT = 1_500;
const PLAY_COUNT = 10_000;
const TAGGED_GAME_COUNT = 500;
const BATCH_SIZE = 4_000;
const ORGANIZER = "LucasConnors";

const LOCATIONS = Array.from({ length: 20 }, (_, index) => `Location ${index + 1}`);
const INVENTORY_LOCATIONS = ["Shelf A", "Shelf B", "Shelf C", "Closet", "Office", "Garage"];
const TAGS = Array.from({ length: 12 }, (_, index) => `Tag ${index + 1}`);

type Row = Record<string, string | number | boolean | null>;

async function insertInBatches(sql: postgres.Sql, table: string, rows: Row[]) {
  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    const batch = rows.slice(start, start + BATCH_SIZE);
    await sql`insert into ${sql(table)} ${sql(batch)}`;
  }
}

/** Fills the bgg and where_to_play tables with data that has the size of the real database. */
export async function generatePerfData(sql: postgres.Sql, seed = 20260101) {
  const random = createRandom(seed);
  // A separate sequence, so that categories and publishers do not change the other generated data.
  const taxonomyRandom = createRandom(seed + 1);
  const gameIds = Array.from({ length: PERF_GAME_COUNT }, (_, index) => PERF_FIRST_GAME_ID + index);

  const publishers = Array.from({ length: PUBLISHER_COUNT }, (_, index) => ({
    id: index + 1,
    name: `Perf Publisher ${index + 1}`,
  }));
  await insertInBatches(sql, "bgg.publishers", publishers);

  const games: Row[] = gameIds.map((bgg_id, index) => {
    const minPlayers = random.integer(1, 4);
    const minPlaytime = random.integer(5, 120);
    return {
      bgg_id,
      name: `Perf Game ${String(index).padStart(5, "0")}`,
      year_published: random.chance(0.1) ? null : random.integer(1950, 2024),
      min_players: random.chance(0.05) ? null : minPlayers,
      max_players: random.chance(0.05) ? null : random.integer(minPlayers, 8),
      min_playtime_minutes: random.chance(0.1) ? null : minPlaytime,
      max_playtime_minutes: random.chance(0.1) ? null : minPlaytime + random.integer(0, 120),
      bgg_rating: random.chance(0.1) ? null : Math.round((4 + random.next() * 5) * 10) / 10,
      bgg_rank: random.chance(0.3) ? null : index + 1,
      type: random.chance(0.15) ? "expansion" : "base_game",
      weight: random.chance(0.1) ? null : Math.round((1 + random.next() * 4) * 10) / 10,
      primary_publisher_id: taxonomyRandom.chance(0.05)
        ? null
        : taxonomyRandom.integer(1, PUBLISHER_COUNT),
    };
  });
  await insertInBatches(sql, "bgg.games", games);
  await insertInBatches(
    sql,
    "bgg.game_names",
    games.map((game) => ({ bgg_id: game.bgg_id as number, name: game.name as string })),
  );

  const mechanics = Array.from({ length: MECHANIC_COUNT }, (_, index) => ({
    id: index + 1,
    name: `Perf Mechanic ${index + 1}`,
  }));
  await insertInBatches(sql, "bgg.mechanics", mechanics);
  const families = Array.from({ length: FAMILY_COUNT }, (_, index) => ({
    id: index + 1,
    name: `Perf Family ${index + 1}`,
  }));
  await insertInBatches(sql, "bgg.families", families);

  const categories = Array.from({ length: CATEGORY_COUNT }, (_, index) => ({
    id: index + 1,
    name: `Perf Category ${index + 1}`,
  }));
  await insertInBatches(sql, "bgg.categories", categories);
  const gameCategories: Row[] = [];
  for (const bgg_id of gameIds) {
    const categoryIds = new Set<number>();
    for (let count = taxonomyRandom.integer(1, 4); categoryIds.size < count; ) {
      categoryIds.add(taxonomyRandom.integer(1, CATEGORY_COUNT));
    }
    for (const category_id of categoryIds) gameCategories.push({ bgg_id, category_id });
  }
  await insertInBatches(sql, "bgg.game_categories", gameCategories);

  const gameMechanics: Row[] = [];
  const gameFamilies: Row[] = [];
  const pollRows: Row[] = [];
  for (const bgg_id of gameIds) {
    const mechanicIds = new Set<number>();
    for (let count = random.integer(3, 8); mechanicIds.size < count; ) {
      mechanicIds.add(random.integer(1, MECHANIC_COUNT));
    }
    for (const mechanic_id of mechanicIds) gameMechanics.push({ bgg_id, mechanic_id });

    const familyIds = new Set<number>();
    for (let count = random.integer(0, 5); familyIds.size < count; ) {
      familyIds.add(random.integer(1, FAMILY_COUNT));
    }
    for (const family_id of familyIds) gameFamilies.push({ bgg_id, family_id });

    if (random.chance(0.8)) {
      const vote = () => ({
        best_votes: random.integer(0, 40),
        recommended_votes: random.integer(0, 60),
        not_recommended_votes: random.integer(0, 30),
      });
      for (let player_count = 1; player_count <= 8; player_count += 1) {
        pollRows.push({ bgg_id, player_count, is_plus: false, ...vote() });
      }
      pollRows.push({ bgg_id, player_count: 8, is_plus: true, ...vote() });
    }
  }
  await insertInBatches(sql, "bgg.game_mechanics", gameMechanics);
  await insertInBatches(sql, "bgg.game_families", gameFamilies);
  await insertInBatches(sql, "bgg.player_count_votes", pollRows);

  const collectionItems: Row[] = [];
  for (let index = 0; index < COLLECTION_ITEM_COUNT; index += 1) {
    // One game in five gets a second copy.
    const bgg_id = gameIds[index < 1_200 ? index : random.integer(0, 1_199)] as number;
    collectionItems.push({
      collection_item_id: 1_000_000 + index,
      username: ORGANIZER,
      bgg_id,
      own: random.chance(0.6),
      prev_owned: random.chance(0.1),
      for_trade: random.chance(0.05),
      want: random.chance(0.1),
      want_to_play: random.chance(0.15),
      want_to_buy: random.chance(0.05),
      wishlist: random.chance(0.1),
      preordered: random.chance(0.02),
      user_rating: random.chance(0.4) ? null : random.integer(1, 10),
      inventory_location: random.chance(0.3) ? null : random.pick(INVENTORY_LOCATIONS),
      acquisition_date: random.chance(0.4)
        ? null
        : `20${random.integer(10, 24)}-0${random.integer(1, 9)}-1${random.integer(0, 9)}`,
    });
  }
  await insertInBatches(sql, "bgg.collection_items", collectionItems);

  const plays: Row[] = Array.from({ length: PLAY_COUNT }, (_, index) => ({
    play_id: 1_000_000 + index,
    username: ORGANIZER,
    // Plays concentrate on the first 3,000 games.
    bgg_id: gameIds[random.integer(0, 2_999)] as number,
    played_on: `20${random.integer(10, 24)}-0${random.integer(1, 9)}-1${random.integer(0, 9)}`,
    quantity: random.integer(1, 4),
    location: random.chance(0.05) ? null : random.pick(LOCATIONS),
    player_count: random.chance(0.01) ? null : random.integer(1, 8),
  }));
  await insertInBatches(sql, "bgg.plays", plays);

  const tags: Row[] = [];
  for (const bgg_id of gameIds.slice(0, TAGGED_GAME_COUNT)) {
    const chosen = new Set<string>();
    for (let count = random.integer(1, 3); chosen.size < count; ) chosen.add(random.pick(TAGS));
    for (const tag of chosen) tags.push({ username: ORGANIZER, bgg_id, tag });
  }
  await insertInBatches(sql, "bgg.game_tags", tags);

  // The ids come from the identity column of the table.
  const collectionRows = await sql<{ id: number }[]>`
    insert into where_to_play.collections (name, kind, is_private)
    select 'Perf Collection ' || number,
      (array['cafe', 'convention', 'individual'])[number % 3 + 1]::where_to_play.collection_kind,
      false
    from generate_series(1, ${COLLECTION_COUNT}::integer) as number
    returning id`;
  const collectionIds = collectionRows.map((row) => row.id);

  const collectionGames = new Map<string, Row>();
  while (collectionGames.size < COLLECTION_GAME_COUNT) {
    const collection_id = random.pick(collectionIds);
    const bgg_id = gameIds[random.integer(0, PERF_GAME_COUNT - 1)] as number;
    collectionGames.set(`${collection_id}:${bgg_id}`, { collection_id, bgg_id });
  }
  await insertInBatches(sql, "where_to_play.collection_games", [...collectionGames.values()]);
}
