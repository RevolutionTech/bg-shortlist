# 0004: Filter Engine

Status: accepted

## Context

Decision 0002 says the server turns a filter into SQL. This record lists the rules of that engine. The organizer made these choices.

## Decision

- **A filter is a tree.** `{ version: 1, root }`. Nodes are groups (AND or OR), saved filter references, and criteria. Any node can have NOT. The tree has at most 8 levels of groups and 200 nodes. The Zod schema in `server/src/filters/definition.ts` is the single definition.
- **The server compiles the tree to one SQL condition** over `bgg.games`. Every value is a query parameter. Each criterion is never NULL.
- **Missing values never match.** NOT of such a criterion does match.
- **An empty group has no effect**, also with NOT. A group whose children all have no effect also has no effect. No filter, or a filter with no effect, matches all games.
- **Saved filter references expand at request time.** A change to a referenced filter changes the result at once. Saving a filter checks that every reference exists and that there is no cycle. Saves take a lock, so two saves cannot close a cycle together. Expanding checks for cycles again.
- **A saved filter cannot be deleted** while another filter or a Draft or Open shortlist uses it. A Past shortlist keeps its own copy and does not block a delete.
- **Collection, plays and tags are the data of one BGG account**, `bg_shortlist.settings.bgg_username`. A game can have several copies in the collection. Statuses and locations are the union of all copies.
- **A game with no plays has a play count of 0.**
- **Play count has optional subfilters:** a list of locations, a range of dates (inclusive, one end can be empty), and a number of players. Each subfilter narrows the plays that the count adds up, and they combine with AND. A play with no date or no player count does not pass a subfilter on that value. So "never played at 4 players" matches games with a count of 0 for those plays.
- **Playing time** uses the known bound for both ends when one is missing.
- **Player count polls:** the row for N players is the plain row, or else the "M+" row with the largest M below N. A poll has enough data at `settings.sufficient_votes` votes. Best means more best votes than recommended and than not recommended votes. Recommended means less than 15% not recommended votes. Each criterion says if games with too little data match.
- **Primary publisher:** the first publisher that BGG lists. where-to-play makes this approximation. Null means unknown or none.
- **Tags:** a game with no tags matches "has none", because the tags are not complete yet.
- **Search sorts** put missing values last in both directions. Ties sort by name, then by BGG ID.

## Consequences

- Speed is a requirement (NFR-1: under 1 second). `pnpm test:perf` checks it on 20,000 generated games. It adds no index to a `bgg` table, because where-to-play owns them. If a query is too slow, report it and ask where-to-play for an index.
- A new criterion needs a schema type, SQL, fixture games and a test.
- The expanded tree is limited to 5,000 nodes, because references can multiply the size.
