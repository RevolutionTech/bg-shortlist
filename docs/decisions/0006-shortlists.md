# 0006: Organizer Shortlists

Status: accepted

## Context

The organizer turns a filter into a shortlist for one event. This record lists the rules that the organizer chose.

## Decision

- **Phases.** Open (the organizer edits and participants vote on games), Past (the end date is before today in `settings.time_zone`). The end date alone decides the phase. A shortlist is Open from the start: the organizer shares the link when it is ready. Any phase can be deleted. (The first version had a Draft phase that hid the games until the organizer opened the shortlist. The organizer removed it, because nobody sees a shortlist before they get the link.)
- **A shortlist is a copy.** Create copies the games that match the filter now. A later change to the filter or to the BGG data does not change the list. The shortlist keeps a copy of the filter and a link to the saved filter, if there is one.
- **Update from filter** is an explicit step with a preview. It removes only games that the filter added and that no longer match. Games that the organizer added by hand stay. It adds every matching game that is not in the list, except games that the organizer removed by hand. Those stay out until the organizer adds them by hand. (The first version brought them back. The organizer changed this rule.) A removed game is never deleted: its row stays with `is_active = false`, so its votes come back when the game comes back. `removed_by` says who removed it, the filter or the organizer. For removals before this column, the migration knows only those of the last update. It counts all others as removed by hand.
- **Remove games with no thumbs up** takes out every active game that nobody gave a thumbs up, also if it has thumbs down, after a confirmation. It counts as a removal by hand. The page offers it only for an Open shortlist where at least one game has a thumbs up. The server decides which games have no thumbs up at that moment.
- **Name.** If the organizer leaves the name empty, the page makes it from the location and the dates, for example "The cafe · Fri, May 1, 2999". A generated name follows later changes to the location and the dates. The server still requires a name.
- **Game details.** A click on a game shows its description, primary publisher, categories, mechanics, and best and recommended player counts, with the poll rules of the filter (see 0004). The SQL function `bg_shortlist.game_details` builds them for `GET /api/games/:bggId` and `GET /api/share/:shareToken/games/:bggId`. The second route returns only active games of the shortlist.
- **Which filter an update uses.** A shortlist from a saved filter follows the current definition of that filter. Applying the update stores it as the new copy. A shortlist from an unsaved filter uses its stored copy. Saved filters in it resolve to their current versions.
- **When the page offers an update.** A cheap check runs first. The source filter, or a saved filter that it refers to at any depth, has a newer definition than the last update, or a BGG sync succeeded after the last update. Only then the server computes the diff. The page shows the banner only if the diff is not empty. Apply computes the diff again, in the same transaction, with the shortlist row locked.
- **At most 500 active games.** Create refuses with 400 `too_many_games`. Add by hand and apply refuse with 409. The limit keeps the page and the share page quick on a phone.
- **Past is read-only.** Every change except delete answers 409 `shortlist_past`. The organizer may set the end date of an Open shortlist before today. It is then Past at once.
- **Votes.** While a shortlist is Open, each participant gives each game a thumbs up (`1`), a thumbs down (`-1`), or no vote. A participant can change or clear a vote. The table is `bg_shortlist.votes`. The function is `bg_shortlist_api.set_vote` (`null` clears). The route is `PUT /api/share/:shareToken/games/:bggId/vote` with `{ vote: 1 | -1 | null }`.
- **Who sees which votes.** `get_shortlist` sends each game's number of thumbs up and thumbs down, the names and colors of the people who gave a thumbs up, and the vote of the calling device. It never says who gave a thumbs down. The organizer API sends both lists of names.
- **Score.** The score of a game is thumbs up minus thumbs down. The "Votes" sort puts the best score first. On a tie, the game with fewer thumbs down comes first, then the game name. The direction button reverses the score and thumbs-down order. The old "Interested" marks became thumbs up when this was added.
- **Responded** means a participant has at least one vote (up or down) on an active game. A participant with no such vote has not responded.
- **Share link** is `<origin>/s/<share token>`. The QR code shows only for an Open shortlist.
- **Participant colors.** There are 9 colors that differ clearly from each other: red, orange, yellow, green, cyan, blue, purple, pink, brown. A new participant gets a color that few people use on the shortlist. A color is never the only cue: the name is always shown. The color is not the same as that of another participant with the same name, unless all colors are in use.
- **Joining.** A browser keeps `{ deviceToken, name, color }` in local storage (key `bg-shortlist.participant`). The device token is made once and used on every shortlist. A new browser or device is a new participant. When a browser has a saved name, it joins an Open shortlist at once. Otherwise a name form shows above the games, and the vote buttons stay off until the person joins.
- **Rename** changes the name on this shortlist and the saved name. Other shortlists keep the name that they have.
- **Stable colors.** Join and rename answers carry the color. The browser saves it and sends it as `preferredColor` on the next join. The server uses it only if no one on that shortlist has it. Otherwise the normal color rules apply. This also covers a participant with the same name.
- **Private sort values.** `get_shortlist` sends the organizer's rating, play count, last play and acquisition date of each game, so participants can sort by them. Anyone with the link can see them. The organizer chose this.
- **The participant page** sorts in the browser. The sort and direction are in the address (`sort`, `dir`). The default is the score, best first, then fewer thumbs down, then by name. A game with no value for a sort goes last. A Past shortlist shows all results and disables the vote buttons. The page refreshes every 30 seconds and when the window gets focus.
- **The app does not store which games the organizer selects.**

## Consequences

- Organizer routes are at `/api/shortlists`. Participant routes are at `/api/share/:shareToken`. The two APIs first shared one base path, which forced a sign-in check on each route and a UUID pattern on `GET /:id`. A separate path lets the sign-in check cover the whole organizer group.
- The tests invent their own games with unique years, so a filter picks a known set and the limit of 500 needs no large fixture.
