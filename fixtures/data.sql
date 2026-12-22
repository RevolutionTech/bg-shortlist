-- Hand-written test data. It is not a copy of production data.
-- Milestone 2 extends it to cover every filter criterion.

insert into bgg.users (username) values ('LucasConnors');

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
  (266192, 'Wingspan');

insert into bgg.collection_items (collection_item_id, username, bgg_id, own) values
  (1, 'LucasConnors', 13, true),
  (2, 'LucasConnors', 822, true),
  (3, 'LucasConnors', 9209, true),
  (4, 'LucasConnors', 30549, true),
  (5, 'LucasConnors', 230802, true),
  (6, 'LucasConnors', 266192, true);
