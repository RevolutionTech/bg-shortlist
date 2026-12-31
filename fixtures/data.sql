-- Hand-written test data. It is not a copy of production data.
-- Games with an ID from 900001 are invented. Each name says the case that the game covers.

insert into bgg.users (username) values ('LucasConnors'), ('OtherPerson');

insert into bgg.games (
  bgg_id, name, year_published, min_players, max_players, min_playtime_minutes,
  max_playtime_minutes, bgg_rating, bgg_rank, type, weight, image_url
) values
  (13, 'Catan', 1995, 3, 4, 60, 120, 7.1, 450, 'base_game', 2.3, 'https://example.test/images/catan.jpg'),
  (822, 'Carcassonne', 2000, 2, 5, 30, 45, 7.4, 230, 'base_game', 1.9, 'https://example.test/images/carcassonne.jpg'),
  (9209, 'Ticket to Ride', 2004, 2, 5, 30, 60, 7.4, 190, 'base_game', 1.8, 'https://example.test/images/ticket-to-ride.jpg'),
  (30549, 'Pandemic', 2008, 2, 4, 45, 45, 7.6, 120, 'base_game', 2.4, 'https://example.test/images/pandemic.jpg'),
  (230802, 'Azul', 2017, 2, 4, 30, 45, 7.8, 60, 'base_game', 1.8, 'https://example.test/images/azul.jpg'),
  (266192, 'Wingspan', 2019, 1, 5, 40, 70, 8.1, 25, 'base_game', 2.5, 'https://example.test/images/wingspan.jpg');

insert into bgg.game_names (bgg_id, name) values
  (13, 'Catan'),
  (822, 'Carcassonne'),
  (9209, 'Ticket to Ride'),
  (30549, 'Pandemic'),
  (230802, 'Azul'),
  (266192, 'Wingspan'),
  -- Alternate names, for search.
  (13, 'Die Siedler von Catan'),
  (13, 'The Settlers of Catan'),
  (230802, 'Azul: Collector''s Edition');

insert into bgg.collection_items (collection_item_id, username, bgg_id, own) values
  (1, 'LucasConnors', 13, true),
  (2, 'LucasConnors', 822, true),
  (3, 'LucasConnors', 9209, true),
  (4, 'LucasConnors', 30549, true),
  (5, 'LucasConnors', 230802, true),
  (6, 'LucasConnors', 266192, true);

-- Invented games. A column that a case does not test has a plain default:
-- year 2010, 2 to 4 players, 30 to 60 minutes, base game.
insert into bgg.games (
  bgg_id, name, year_published, min_players, max_players, min_playtime_minutes,
  max_playtime_minutes, bgg_rating, bgg_rank, type, weight
) values
  -- Game type
  (900101, 'Type Base Game', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900102, 'Type Expansion', 2010, 2, 4, 30, 60, null, null, 'expansion', null),
  (900103, 'Type Missing', 2010, 2, 4, 30, 60, null, null, null, null),
  -- Year published
  (900111, 'Year 2010', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900112, 'Year 2015', 2015, 2, 4, 30, 60, null, null, 'base_game', null),
  (900113, 'Year Missing', null, 2, 4, 30, 60, null, null, 'base_game', null),
  (900114, 'Year Negative 500', -500, 2, 4, 30, 60, null, null, 'base_game', null),
  (900115, 'Year 2020', 2020, 2, 4, 30, 60, null, null, 'base_game', null),
  -- Playing time
  (900121, 'Time 20 to 40', 2010, 2, 4, 20, 40, null, null, 'base_game', null),
  (900122, 'Time Minimum Only 45', 2010, 2, 4, 45, null, null, null, 'base_game', null),
  (900123, 'Time Maximum Only 90', 2010, 2, 4, null, 90, null, null, 'base_game', null),
  (900124, 'Time Missing', 2010, 2, 4, null, null, null, null, 'base_game', null),
  (900125, 'Time 60 to 120', 2010, 2, 4, 60, 120, null, null, 'base_game', null),
  (900126, 'Time Fixed 15', 2010, 2, 4, 15, 15, null, null, 'base_game', null),
  -- Official player count
  (900131, 'Players 2 to 4', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900132, 'Players 1 to 1', 2010, 1, 1, 30, 60, null, null, 'base_game', null),
  (900133, 'Players 3 to 3', 2010, 3, 3, 30, 60, null, null, 'base_game', null),
  (900134, 'Players 2 to 6', 2010, 2, 6, 30, 60, null, null, 'base_game', null),
  (900135, 'Players Missing', 2010, null, null, 30, 60, null, null, 'base_game', null),
  (900136, 'Players Minimum Only 2', 2010, 2, null, 30, 60, null, null, 'base_game', null),
  -- Collection status, copies and inventory location
  (900201, 'Collection Owned Only', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900202, 'Collection Previously Owned Only', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900203, 'Collection For Trade Only', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900204, 'Collection Want Only', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900205, 'Collection Want To Play Only', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900206, 'Collection Want To Buy Only', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900207, 'Collection Wishlist Only', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900208, 'Collection Preordered Only', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900209, 'Collection Two Copies Own And Wishlist', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900210, 'Collection One Copy Own And Want To Play', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900211, 'Collection Not In Collection', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900212, 'Collection Owned By Other User Only', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900213, 'Collection Item Without Status', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900214, 'Collection Two Copies Own And Want To Play', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900220, 'Location Shelf A', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900221, 'Location Two Copies Shelf A And Shelf B', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900222, 'Location Copy With Shelf B And Copy Without', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900223, 'Location In Collection Without Location', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900225, 'Location Shelf A Of Other User Only', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  -- Mechanics and families
  (900301, 'Taxonomy Three Mechanics Two Families', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900302, 'Taxonomy Two Mechanics One Family', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900303, 'Taxonomy One Mechanic One Family', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900304, 'Taxonomy No Mechanics No Families', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900305, 'Taxonomy Workers Mechanic Three Families', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  -- Categories and primary publisher
  (900311, 'Taxonomy Three Categories Publisher One', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900312, 'Taxonomy Two Categories Publisher Two', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900313, 'Taxonomy One Category Publisher Three', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900314, 'Taxonomy No Categories With Publisher', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900315, 'Taxonomy One Category No Publisher', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  -- Plays
  (900401, 'Plays Once At Home', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900402, 'Plays Three In One Row At Home', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900403, 'Plays Home Twice And Cafe Once', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900404, 'Plays Only At Cafe', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900405, 'Plays Never', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900406, 'Plays By Other User Only', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900407, 'Plays Five In Two Rows At Home', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900408, 'Plays Two Without Location', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  -- Sorting
  (900501, 'Sort Alpha', 2001, 2, 4, 30, 60, 8.0, 10, 'base_game', 3.0),
  (900502, 'Sort Bravo', 2002, 2, 4, 20, 30, 7.0, 20, 'base_game', 2.0),
  (900503, 'Sort Charlie', null, null, null, null, null, null, null, 'base_game', null),
  (900504, 'Sort Delta', 2002, 2, 4, null, 30, 7.0, 20, 'base_game', 2.0),
  (900505, 'Sort Echo', 1999, 2, 4, 120, 180, 9.0, 5, 'base_game', 4.0),
  (900506, 'Sort Foxtrot', 2005, 2, 4, 45, null, 6.0, 30, 'base_game', 1.5),
  -- Player count polls
  (900601, 'Poll Exactly Five Votes Best At 3', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900602, 'Poll Four Votes Insufficient At 3', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900603, 'Poll Best Tie At 3', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900604, 'Poll Not Recommended Exactly 15 Percent At 3', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900605, 'Poll Not Recommended Just Under 15 Percent At 3', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900606, 'Poll Plain Row At 5 Beats Plus Row 4+', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900607, 'Poll Plus Row 4+ Only', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900608, 'Poll Two Plus Rows 3+ And 5+', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900609, 'Poll No Rows', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900610, 'Poll Row For 2 Only', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  -- Tags
  (900801, 'Tags A And B', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900802, 'Tags A Only', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900803, 'Tags B And C', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900804, 'Tags None', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900805, 'Tags A Of Other User Only', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  -- Where to play collections
  (900901, 'Venue Only In Cafe', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900902, 'Venue In Cafe And Convention', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900903, 'Venue In Cafe Convention And Library', 2010, 2, 4, 30, 60, null, null, 'base_game', null),
  (900904, 'Venue In No Collection', 2010, 2, 4, 30, 60, null, null, 'base_game', null);

insert into bgg.game_names (bgg_id, name)
select bgg_id, name from bgg.games where bgg_id >= 900001;

insert into bgg.categories (id, name) values
  (9201, 'Test Category Dice'),
  (9202, 'Test Category Cards'),
  (9203, 'Test Category Animals');

insert into bgg.game_categories (bgg_id, category_id) values
  (900311, 9201), (900311, 9202), (900311, 9203),
  (900312, 9201), (900312, 9202),
  (900313, 9201),
  (900315, 9203);

insert into bgg.publishers (id, name) values
  (9301, 'Test Publisher Zulu'),
  (9302, 'Test Publisher Alpha'),
  (9303, 'Test Publisher Mike');

update bgg.games set primary_publisher_id = 9301 where bgg_id in (900311, 900314);
update bgg.games set primary_publisher_id = 9302 where bgg_id = 900312;
update bgg.games set primary_publisher_id = 9303 where bgg_id = 900313;

insert into bgg.mechanics (id, name) values
  (9001, 'Test Mechanic Dice'),
  (9002, 'Test Mechanic Cards'),
  (9003, 'Test Mechanic Workers');

insert into bgg.game_mechanics (bgg_id, mechanic_id) values
  (900301, 9001), (900301, 9002), (900301, 9003),
  (900302, 9001), (900302, 9002),
  (900303, 9001),
  (900305, 9003);

insert into bgg.families (id, name) values
  (9101, 'Test Series: Alpha'),
  (9102, 'Test Series: Beta'),
  (9103, 'Test Family Gamma');

insert into bgg.game_families (bgg_id, family_id) values
  (900301, 9101), (900301, 9102),
  (900302, 9101),
  (900303, 9102),
  (900305, 9101), (900305, 9102), (900305, 9103);

-- Collection items of LucasConnors, and a few of OtherPerson that no filter may use.
insert into bgg.collection_items (
  collection_item_id, username, bgg_id, own, prev_owned, for_trade, want, want_to_play,
  want_to_buy, wishlist, preordered, user_rating, inventory_location, acquisition_date
) values
  (101, 'LucasConnors', 900201, true, false, false, false, false, false, false, false, null, null, null),
  (102, 'LucasConnors', 900202, false, true, false, false, false, false, false, false, null, null, null),
  (103, 'LucasConnors', 900203, false, false, true, false, false, false, false, false, null, null, null),
  (104, 'LucasConnors', 900204, false, false, false, true, false, false, false, false, null, null, null),
  (105, 'LucasConnors', 900205, false, false, false, false, true, false, false, false, null, null, null),
  (106, 'LucasConnors', 900206, false, false, false, false, false, true, false, false, null, null, null),
  (107, 'LucasConnors', 900207, false, false, false, false, false, false, true, false, null, null, null),
  (108, 'LucasConnors', 900208, false, false, false, false, false, false, false, true, null, null, null),
  (109, 'LucasConnors', 900209, true, false, false, false, false, false, false, false, 6.0, null, '2020-01-01'),
  (110, 'LucasConnors', 900209, false, false, false, false, false, false, true, false, 9.0, null, '2022-02-02'),
  (111, 'LucasConnors', 900210, true, false, false, false, true, false, false, false, null, null, null),
  (112, 'OtherPerson', 900212, true, false, false, false, false, false, false, false, null, null, null),
  (113, 'LucasConnors', 900213, false, false, false, false, false, false, false, false, 4.0, null, null),
  (114, 'LucasConnors', 900214, true, false, false, false, false, false, false, false, null, null, null),
  (115, 'LucasConnors', 900214, false, false, false, false, true, false, false, false, null, null, null),
  (120, 'LucasConnors', 900220, true, false, false, false, false, false, false, false, null, 'Shelf A', null),
  (121, 'LucasConnors', 900221, true, false, false, false, false, false, false, false, null, 'Shelf A', null),
  (122, 'LucasConnors', 900221, true, false, false, false, false, false, false, false, null, 'Shelf B', null),
  (123, 'LucasConnors', 900222, true, false, false, false, false, false, false, false, null, 'Shelf B', null),
  (124, 'LucasConnors', 900222, true, false, false, false, false, false, false, false, null, null, null),
  (125, 'LucasConnors', 900223, true, false, false, false, false, false, false, false, null, null, null),
  (126, 'OtherPerson', 900225, true, false, false, false, false, false, false, false, null, 'Shelf A', null),
  (151, 'LucasConnors', 900501, true, false, false, false, false, false, false, false, 9.0, null, '2020-01-01'),
  (152, 'LucasConnors', 900502, true, false, false, false, false, false, false, false, 5.0, null, '2021-01-01'),
  (154, 'LucasConnors', 900504, true, false, false, false, false, false, false, false, 5.0, null, '2021-01-01'),
  (155, 'LucasConnors', 900505, true, false, false, false, false, false, false, false, 10.0, null, '2019-09-09'),
  (156, 'LucasConnors', 900506, true, false, false, false, false, false, false, false, null, null, null);

insert into bgg.plays (play_id, username, bgg_id, played_on, quantity, location, player_count) values
  (1001, 'LucasConnors', 900401, '2023-01-01', 1, 'Home', 2),
  (1002, 'LucasConnors', 900402, '2023-01-02', 3, 'Home', 4),
  (1003, 'LucasConnors', 900403, '2023-01-03', 2, 'Home', 4),
  (1004, 'LucasConnors', 900403, '2023-01-04', 1, 'Cafe', 2),
  (1005, 'LucasConnors', 900404, '2023-01-05', 1, 'Cafe', 3),
  (1006, 'OtherPerson', 900406, '2023-01-06', 4, 'Home', 4),
  (1007, 'LucasConnors', 900407, '2023-01-07', 2, 'Home', 4),
  (1008, 'LucasConnors', 900407, '2023-01-08', 3, 'Home', 5),
  -- No date and no player count: the play of a game that was logged without them.
  (1009, 'LucasConnors', 900408, null, 2, null, null),
  (1051, 'LucasConnors', 900501, '2023-01-01', 2, 'Home', 3),
  (1052, 'LucasConnors', 900501, '2023-03-03', 1, 'Home', 4),
  (1053, 'LucasConnors', 900502, '2022-02-02', 1, 'Home', 2),
  (1054, 'LucasConnors', 900504, '2022-02-02', 1, 'Home', 2),
  (1055, 'LucasConnors', 900505, '2024-01-01', 6, 'Home', 5),
  (1056, 'LucasConnors', 900505, '2024-04-04', 4, 'Cafe', 3),
  (1057, 'OtherPerson', 900506, '2024-05-05', 9, 'Home', 6);

-- Polls: the votes are best, recommended and not recommended.
insert into bgg.player_count_votes (
  bgg_id, player_count, is_plus, best_votes, recommended_votes, not_recommended_votes
) values
  (900601, 3, false, 3, 2, 0),
  (900602, 3, false, 3, 1, 0),
  (900603, 3, false, 3, 3, 0),
  (900604, 3, false, 10, 7, 3),
  (900605, 3, false, 10, 8, 3),
  (900606, 4, true, 10, 0, 0),
  (900606, 5, false, 0, 1, 9),
  (900607, 4, true, 6, 2, 0),
  (900608, 3, true, 0, 0, 10),
  (900608, 5, true, 10, 0, 0),
  (900610, 2, false, 5, 5, 0);

insert into bgg.game_tags (username, bgg_id, tag) values
  ('LucasConnors', 900801, 'Tag A'), ('LucasConnors', 900801, 'Tag B'),
  ('LucasConnors', 900802, 'Tag A'),
  ('LucasConnors', 900803, 'Tag B'), ('LucasConnors', 900803, 'Tag C'),
  ('OtherPerson', 900805, 'Tag A');

insert into where_to_play.collections (id, name, kind, is_private, location) overriding system value values
  (9001, 'Test Cafe', 'cafe', false, 'Testville'),
  (9002, 'Test Convention', 'convention', false, null),
  (9003, 'Test Library', 'individual', true, null),
  (9004, 'Sort Test Shelf', 'individual', false, null);

insert into where_to_play.collection_games (collection_id, bgg_id) values
  (9001, 900901), (9001, 900902), (9001, 900903),
  (9002, 900902), (9002, 900903),
  (9003, 900903),
  (9004, 900501), (9004, 900502), (9004, 900503), (9004, 900504), (9004, 900505), (9004, 900506);

-- Sync runs for the sync status. "collection" last succeeded. "plays" last failed, after an older
-- success. "tags" failed once, before its last success, so its error stays hidden.
insert into bgg.sync_runs (job, started_at, finished_at, status, error) values
  ('collection', '2026-01-02 08:00+00', '2026-01-02 08:05+00', 'succeeded', null),
  ('plays', '2026-01-01 08:00+00', '2026-01-01 08:05+00', 'succeeded', null),
  ('plays', '2026-01-02 08:00+00', '2026-01-02 08:01+00', 'failed', 'BGG answered 429 Too Many Requests'),
  ('tags', '2026-01-01 08:00+00', '2026-01-01 08:01+00', 'failed', 'Old error that is hidden'),
  ('tags', '2026-01-02 08:00+00', '2026-01-02 08:03+00', 'succeeded', null);
