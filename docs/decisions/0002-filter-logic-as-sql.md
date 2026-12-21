# 0002: Filter Logic as SQL on the Server

Status: accepted

## Context

A shortlist comes from a filter over the games of a BGG collection. A filter has criteria such as player count, play time, weight, and collection. The same filter must give the same games everywhere: in the filter editor, in the preview, and when a shortlist updates.

## Decision

- A filter is stored as JSON (`saved_filters.definition`).
- The server turns the JSON into one SQL query over the `bgg` tables. The database does the filtering.
- The client never filters games itself. It sends a definition and shows the result.
- A shortlist keeps a copy of its filter (`shortlists.filter_definition`), so a later change to a saved filter does not change an existing shortlist by surprise.

## Consequences

- One implementation of the rules. Tests run it against a real database with fixture data.
- New criteria need server code and fixture data, not client code.
- The server must build the SQL from validated, known parts only. Never put user text in SQL.
- This is milestone 2. Milestone 1 only stores the definitions.
