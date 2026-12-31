# 0005: Filter UI

Status: accepted

## Context

The organizer searches and filters the games on one page. The filter engine is in decision 0004. The organizer made these choices.

## Decision

- **The address holds the state.** The search text (`q`), the sort (`sort`, `dir`), the filter (`filter`) and the loaded saved filter (`saved`) are search params. Reload, back and bookmarks keep them. A param that is not valid is dropped, so a bad link shows the page with no filter. The view (compact, expanded, grid) is not in the address. It stays in local storage.
- **The client uses the schema of the server.** The filter is checked with `filterDefinitionSchema`, in the address, in each criterion sheet, and on the server.
- **A chip is a shortcut for one criterion.** Tapping a chip opens the sheet of that criterion. Confirm adds the criterion as a direct child of the main group. If the main group already has a criterion of that kind, the chip shows its value, and tapping it edits that criterion. A criterion in the main group that has no chip of its own also shows as a chip, so it can be edited or cleared. The first chips are collection status, recommended player count and playing time. The organizer can change them. The setting is in `bg_shortlist.settings.chip_criteria`.
- **"Only values with results"** is a switch in the pickers of primary publishers, categories, mechanics, families, locations, tags and collections. It is off at first. When it is on, the picker lists only values that still give at least one game, with the number of games. The games are those that match all other criteria. "All other criteria" is the whole filter without the criterion that the sheet edits. For a new criterion it is the whole filter. The search text applies too.
- **A saved filter is opened as a copy.** The editor shows "Saved filter: name" and "· changed" when the tree is not the same as the saved one. Save writes the copy back. Save as makes a new saved filter. A reference to a saved filter in a tree always means the saved version (decision 0004).
- **Favourite saved filters.** The organizer can star any number of saved filters in the "Open a saved filter" list. Every list of saved filters shows favourites first, then names. The server sets this order, and the optimistic update on the client keeps it. A star is not an edit: it does not change `updated_at` or `definition_updated_at` (the trigger `touch_saved_filter` skips both when only `is_favourite` changes). A duplicate is not a favourite. Pickers that only choose a filter show a plain star and no button.
- **The search text matches any name of a game**, not only the main name. The server normalizes the text in SQL with the same expression as the stored names.
- **Large lists stay quick.** Families are grouped by the text before the first ": ", and the groups are closed. A search shows at most 100 values.
- **Moving items.** Each item has "Move to…". Drag and drop does the same between groups, with the mouse, touch or the keyboard.

## Consequences

- A new criterion needs a form in `client/src/components/filter/criterion-forms.tsx`, a text in `client/src/filters/summary.ts`, and a label in `client/src/filters/criteria.ts`.
- The address can get long for a large filter. Saving the filter gives a short link.
- The count and the list make one query for each change of the filter. The speed test covers them on 20,000 games.
