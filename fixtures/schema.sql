-- Test setup only. Never run this against production.
--
-- The where-to-play repository owns the bgg and where_to_play schemas and their migrations.
-- This file copies only the tables, columns, keys, RLS policies and grants that bg-shortlist
-- uses, as they are in production. When where-to-play changes one of them, change this file.

create extension if not exists pg_trgm with schema extensions;

-- This app's migrations run the same statements, so either repository can run first.
do $$
begin
  if not exists (select from pg_roles where rolname = 'bg_shortlist_organizer') then
    create role bg_shortlist_organizer nologin;
  end if;
  execute format('grant bg_shortlist_organizer to %I with inherit false, set true', current_user);
end
$$;

create schema bgg;

create type bgg.game_type as enum ('base_game', 'expansion');

create table bgg.publishers (
  id integer primary key,
  name text not null
);

create table bgg.games (
  bgg_id integer primary key,
  name text not null,
  year_published smallint,
  description text,
  min_players smallint,
  max_players smallint,
  min_playtime_minutes integer,
  max_playtime_minutes integer,
  bgg_rating real,
  bgg_rank integer,
  type bgg.game_type,
  weight real,
  image_url text,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  primary_publisher_id integer references bgg.publishers (id) on delete set null
);
create index games_primary_publisher_id_idx on bgg.games using btree (primary_publisher_id);

create table bgg.game_names (
  bgg_id integer not null references bgg.games (bgg_id) on delete cascade,
  name text not null,
  name_normalized text not null generated always as (
    btrim(regexp_replace(regexp_replace(lower(name), '[''‘’]', '', 'g'), '[^[:alnum:]]+', ' ', 'g'))
  ) stored,
  constraint game_names_name_normalized_unique unique (name_normalized)
);
create index game_names_bgg_id_idx on bgg.game_names using btree (bgg_id);
create index game_names_name_normalized_trgm_idx on bgg.game_names
  using gin (name_normalized extensions.gin_trgm_ops);

create table bgg.categories (
  id integer primary key,
  name text not null
);

create table bgg.game_categories (
  bgg_id integer not null references bgg.games (bgg_id) on delete cascade,
  category_id integer not null references bgg.categories (id) on delete cascade,
  primary key (bgg_id, category_id)
);
create index game_categories_category_id_idx on bgg.game_categories using btree (category_id);

create table bgg.mechanics (
  id integer primary key,
  name text not null
);

create table bgg.game_mechanics (
  bgg_id integer not null references bgg.games (bgg_id) on delete cascade,
  mechanic_id integer not null references bgg.mechanics (id) on delete cascade,
  primary key (bgg_id, mechanic_id)
);

create table bgg.families (
  id integer primary key,
  name text not null
);

create table bgg.game_families (
  bgg_id integer not null references bgg.games (bgg_id) on delete cascade,
  family_id integer not null references bgg.families (id) on delete cascade,
  primary key (bgg_id, family_id)
);

-- A row with is_plus = true holds the votes for "N+" players, where N is player_count.
create table bgg.player_count_votes (
  bgg_id integer not null references bgg.games (bgg_id) on delete cascade,
  player_count smallint not null,
  is_plus boolean not null default false,
  best_votes integer not null default 0,
  recommended_votes integer not null default 0,
  not_recommended_votes integer not null default 0,
  primary key (bgg_id, player_count, is_plus)
);

create table bgg.users (
  username text primary key,
  synced_at timestamp with time zone
);

create table bgg.collection_items (
  collection_item_id bigint primary key,
  username text not null references bgg.users (username) on delete cascade,
  bgg_id integer not null references bgg.games (bgg_id) on delete cascade,
  own boolean not null default false,
  prev_owned boolean not null default false,
  for_trade boolean not null default false,
  want boolean not null default false,
  want_to_play boolean not null default false,
  want_to_buy boolean not null default false,
  wishlist boolean not null default false,
  preordered boolean not null default false,
  user_rating real,
  inventory_location text,
  acquisition_date date
);
create index collection_items_bgg_id_idx on bgg.collection_items using btree (bgg_id);
create index collection_items_username_idx on bgg.collection_items using btree (username);

create table bgg.plays (
  play_id bigint primary key,
  username text not null references bgg.users (username) on delete cascade,
  bgg_id integer not null references bgg.games (bgg_id) on delete cascade,
  played_on date,
  quantity integer not null default 1,
  location text,
  player_count smallint check (player_count > 0)
);
create index plays_bgg_id_idx on bgg.plays using btree (bgg_id);
create index plays_username_idx on bgg.plays using btree (username);

create table bgg.game_tags (
  username text not null references bgg.users (username) on delete cascade,
  bgg_id integer not null references bgg.games (bgg_id) on delete cascade,
  tag text not null,
  primary key (username, bgg_id, tag)
);

create table bgg.sync_runs (
  id bigint generated always as identity primary key,
  job text not null,
  started_at timestamp with time zone not null default now(),
  finished_at timestamp with time zone,
  status text not null,
  error text
);

grant usage on schema bgg to bg_shortlist_organizer;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'games', 'game_names', 'mechanics', 'game_mechanics', 'families', 'game_families',
    'player_count_votes', 'users', 'collection_items', 'plays', 'game_tags', 'sync_runs',
    'publishers', 'categories', 'game_categories'
  ] loop
    execute format('alter table bgg.%I enable row level security', table_name);
    execute format(
      'create policy %I on bgg.%I for select to bg_shortlist_organizer using (true)',
      table_name || '_select_organizer', table_name
    );
    execute format('grant select on bgg.%I to bg_shortlist_organizer', table_name);
  end loop;
end
$$;

create schema where_to_play;

create type where_to_play.collection_kind as enum ('cafe', 'convention', 'individual');

create table where_to_play.collections (
  id bigint generated always as identity primary key,
  name text not null,
  kind where_to_play.collection_kind not null,
  is_private boolean not null default false,
  location text
);

create table where_to_play.collection_games (
  collection_id bigint not null references where_to_play.collections (id) on delete cascade,
  bgg_id integer not null references bgg.games (bgg_id) on delete cascade,
  primary key (collection_id, bgg_id)
);
create index collection_games_bgg_id_idx on where_to_play.collection_games using btree (bgg_id);

grant usage on schema where_to_play to bg_shortlist_organizer;

alter table where_to_play.collections enable row level security;
create policy collections_select_organizer on where_to_play.collections
  for select to bg_shortlist_organizer using (true);
grant select on where_to_play.collections to bg_shortlist_organizer;

alter table where_to_play.collection_games enable row level security;
create policy collection_games_select_organizer on where_to_play.collection_games
  for select to bg_shortlist_organizer using (true);
grant select on where_to_play.collection_games to bg_shortlist_organizer;
