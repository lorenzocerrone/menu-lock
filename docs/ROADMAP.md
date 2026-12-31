# Roadmap

What comes after the rewrite, agreed with the user on 2026-12-27. Each step is usable on
its own, so the work can stop after any of them.

Where this and `REWRITE_PLAN.md` disagree, this wins. Until a phase ships, the app still
works as `CLAUDE.md` describes; update `CLAUDE.md` in the pull request that changes it.

## Status

Done, 2026-12-27: private hosting (1), one live list (2a), Bought / Have it (2b). Their
sections below say how they work. The steps that follow were written the same day, when
the user stopped to rethink the app around its server. A, B, C, P, E, G, M and the names of D are
done, and so is what S needed before F; the rest of S is parked until a later step needs it.
Cooking mode (K) is done but for saying when to start each preparation. So are recipes in the app (R)
and likes and sorting (F).
Several households, the rest of D, are done too (2026-12-30: someone wanted to try it).
**Now: a round of styling**, "cut paper": the rules and the order of its pull requests are in
[`decisions.md`](decisions.md). No step of the table is under way.
**Next, not started: a trial with other people** (the user, 2026-12-30): the app on a computer with an agent (L)
and a guest version (W), to get feedback and see whether anyone is interested. Hosting your own (H) waits for that
feedback. Their order is under "Opening it to others", proposed and not decided. Keep this line true.

| Step                   | What it adds                                                    | Done when                                                               |
| ---------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------- |
| S. Safety              | Late changes count; damaged data and migrations are handled     | The simulation passes over midnight, and a damaged state repairs itself |
| A. Meal history        | A record of what was cooked                                     | A meal whose day has passed is in the history                           |
| B. Can Claude connect  | A trial: one harmless tool behind the login                     | The Claude app on a phone uses it, signed in as the user                |
| C. One app             | Opens on the plan; the three screens refer to each other        | From any meal, its recipe and what is left to buy are a tap away        |
| P. Planning by Claude  | Tools to read the week, find recipes and change the plan        | "Add some meals for today", said to Claude, shows on both phones        |
| D. Households          | People, each in one household                                   | Two households see different plans; a stranger sees nothing             |
| E. Household recipes   | Own recipes and versions, edited through Claude, with a history | Claude's edit shows on both phones, says who made it, and can be undone |
| G. Groceries by Claude | Tools to read the grocery list, and to add and remove items     | "Put milk on the list", said to Claude, shows on both phones            |
| M. One meal by Claude  | A tool to change an ingredient in one planned meal              | "No onion on Thursday" changes that meal, and not the recipe            |
| K. Cooking mode        | One step at a time on a big screen, run by hand or by Claude    | "Done", said to Claude on a phone, moves the tablet                     |
| R. Recipes in the app  | Edit, add, delete and bring back recipes by hand; start over    | A recipe edited on one phone shows on the other, without an AI app      |
| F. Likes and sorting   | A heart per person; most cooked, not cooked lately              | "What shall we cook?" has a useful first answer                         |
| L. On a computer       | A local program: the app and an agent on the same plan          | "No onion on Thursday", said to Claude, changes the open page           |
| W. Guest version       | A public site that keeps everything on the device               | A plan made on a computer opens on a phone, and no server has it        |
| H. Host your own       | A setup without the user's own settings, as easy as it can be   | Someone else gets their own copy running without help                   |
| X. Delete a household  | Erases all that is stored of a household                        | Nothing of it is left but Cloudflare's restore points                   |
| Later                  | Buying suggestions, prices and receipts, spending               |                                                                         |

S came first because the steps after it store more, and can lose more; the user then found
the rest of it not essential for now (2026-12-27). A is next because it
can't be made up afterwards: the server forgets a day's meals two weeks after it has passed. B is early because E depends on it: recipes are edited only through an AI app over
MCP (the user, 2026-12-27), so if it can't connect, E needs another way in.
C needs none of the others. P came up when
the user tried to plan through Claude (issue #26). Only the names of D come before E, because
an edit records who made it. G and M came from comparing Claude's tools with what a person can do
in the app (2026-12-29); they are small and change nothing stored, so they go before F.
The user then put K between M and F (2026-12-29).

## Starting a step

**This is a direction, not an order to carry out** (the user, 2026-12-27). It was written
before any of it was tried. So before writing code for a step:

1. **Read** the step here, its files in the code, and what `decisions.md` says about them.
   The code wins over this page where they differ.
2. **Ask whether it is still right**: do the reasons hold, did the last step teach
   something, is there a simpler way, is the order still good? Say so if not.
3. **Check there is enough to go on.** Look up what can be looked up, and try out what is
   uncertain. Each step ends with the questions known today; expect to find more.
4. **Talk to the user**: what you would build in a few plain sentences, what you would
   change here, and the open questions, each with a recommendation. Pictures for anything
   visible. **Wait for the answers; don't choose for the user and build on.**
5. Write the answers into the step, then build it in small pull requests.

When a step ships: its section says how it works now, its decisions go in `decisions.md`,
`CLAUDE.md` describes the app as it has become, and the next step is checked against what
was learned. If a large question comes up halfway, stop and ask again.

## Who it is for

Four groups (the user, 2026-12-30; until then only the first):

- **The user's household and a short list of people they know**, on the user's own Cloudflare account.
- **Anyone with an AI app on their computer**: the plan is kept there (L).
- **Anyone, as a guest**, on a public site that stores nothing about them (W).
- **Anyone who hosts their own copy**, on their own account (H).

**What must hold for all of it** (the user, 2026-12-30): costs can't run away, security is no great
worry, and it stays open source and free. So on what the user hosts:

- No sign-up, no invitations from inside the app, no public pages with anyone's data. A
  person gets in when the user adds them, and is out when the user removes them.
- No passwords or account recovery of our own: Cloudflare Access does the login (its free
  plan includes 50 people).
- Nothing that needs looking after: no central database, no scheduled jobs, no paid
  services, no administration screens.
- When a feature only makes sense with accounts for strangers, it isn't built (see "Public accounts" under
  Later).

## S. Safety

**Before F, a small part of it** (the user, 2026-12-29), because hearts are a new thing that is stored.
Built the same day; `decisions.md` says how it works.

- **The plan, extras, ticks and today's purchases are checked when they are read.** Only what can't be
  read is left out. The original is set aside in the same database for 90 days. Step E did this for
  recipes only.
- **A server that meets data newer than itself leaves it alone**, and so it does with a state it can't
  read at all.
- **An index for forgetting old batches.**
- Not: copies of the database, a download, or numbered migrations before a stored shape changes.

**Decided by the user** (2026-12-29)

- **While the server leaves the data alone, no phone gets in**: each keeps its plan and its changes,
  and the app says why. Claude is told that nothing was read or changed.
- **When a part is left out, the log and Claude say so**, Claude for two weeks. The app says nothing.
- **A state that can't be read at all is never taken for an empty one.** Sharing stops until someone
  repairs it.

**For F**: a table of its own for hearts needs no higher `SHAPE`. A server from before F (put back, or
for some minutes after a deploy) answers a new kind of edit with "refused", and then the phone
forgets it: decide whether that matters.

**The rest was parked by the user on 2026-12-27**, after the late changes (1) and the simulation (5):
worth keeping in mind, not worth building yet. What brings each part back:

- **Migrations (3)**: before the first change to the shape of what is already stored, once
  the app is in use. A new table doesn't need them. An older server put back after such a
  change stops, unless it is from before 2026-12-29: that one takes the newer data for its own.
- **Copies to fall back on (2)**: the last resort. The likeliest cause of a damaged state is a
  check of ours that is too strict, which the copies would fail too.
- **A backup (4)**: not planned (the user, 2026-12-28). For one household and perhaps a few
  friends trying it out, losing data is not the end of the world, and the recipes worth
  keeping go into the repo (step E). There are Cloudflare's 30 days of restore points.

The plan as it was:

Agreed with the user on 2026-12-27, after a simulation of three phones going on and
offline at random. Edits can't corrupt the state: the server takes one batch at a time and
stores it completely or not at all. What it did find, and what to do:

1. **Done: a late change to a past day counts.** Tonight's dinner, moved to Friday without
   signal and sent after midnight, used to disappear. The shared plan now keeps past days
   for two weeks, hidden (`KEEP_PAST_DAYS`).
2. **Done, without the copies: check the state when reading it.** A damaged one stopped the
   server from answering, and nobody was told why. Keep a few recent good copies in the
   database, fall back to the newest, and say so.
3. **Migrations are numbered steps**, run in order in one transaction, each tested on data
   as the version before stored it, with a copy saved first. **Done:** a server that meets
   data newer than itself leaves it alone.
4. **A download of everything the household has**, a backup outside Cloudflare.
5. **Done: the simulation stays**, as a test (`src/state/phones.test.ts`).

Also done: forgetting old batches read the whole table on every change; it has an index now.

## A. Meal history

Done, 2026-12-27; `decisions.md` says how it works. Nothing of it shows in the app yet.

- When a day is two weeks past, and nothing late can change it any more, its meals go from
  the plan (step S keeps them there until then) into a table of their own on the server, as
  purchases do: date, recipe, servings, changes. The history is the two together.
- **Every planned meal counts as cooked** (the user, 2026-12-27). Asking after every meal
  would be a chore, and the history needs to be right only roughly.
- Written under the meal's id, so it can't be recorded twice.
- With the recipe's title, so the history can be read even if the recipe is gone.
- Recipes only, not extras on a day. Step F uses it.

**Where.** `settle` in `src/lib/household.ts` drops past days (`dropBefore`), on the server
in `applyBatch`, and on each phone for itself. Only the server should record.
`worker/household.ts` has the pattern to follow: the `purchases` table and its address.

**To get right**

- "Today" is the phone's, up to a day off the server's (`phoneDay`), so a day can be
  recorded while another phone still shows it.

**Decided by the user** (2026-12-27): a meal can't be taken out of the history for now, and
nothing shows in the app until step F. Showing past days on the plan, to correct them,
could come with step C.

## B. Can Claude connect

**Yes**: the user connected Claude to a preview and it said who they are (2026-12-28).
`decisions.md` says how it works. What follows is the plan as it was.

- Cloudflare's [Managed OAuth](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/managed-oauth/)
  lets an app like Claude sign in through Access, and passes on who it is. It is
  documented, but no one confirms it with the Claude app, and there are reports of Claude
  failing to finish such sign-ins. So: try it before building on it.
- A separate Access application for its address, with the same emails, so the app's own
  login isn't touched. Claude's callback addresses must be on its list.
- A connector is added once, on the web or desktop; the phone can then use it.
- **Not tied to Claude.** The server speaks MCP, an open standard, so any AI app that can
  connect to a remote MCP server and sign in with OAuth should work. Each app's callback
  address has to be added to the Access application's list first. We try and support
  Claude; another app is tried when someone wants to use it.
- The trial's tool only says who is signed in. It reads and changes nothing.
- If it fails: a small OAuth server of our own (Cloudflare has a library), or editing from
  Claude Code only. Decide then.

**Where.** `worker/handle.ts` answers only two addresses, to GET, and trusts one Access
application (`ACCESS_AUD`); an MCP address needs POST and its own. `run_worker_first` in
`wrangler.jsonc` sends only `/api/*` to the server. `worker/access.ts` checks the login but
gives back yes or no: here it starts to say who.

**Looked up on 2026-12-27**: others report that this works, with the emailed code, in
Claude on the web, on the desktop and on phones, with free and paid accounts
([one](https://github.com/jfdg01/examenes/issues/80),
[two](https://github.com/johnmathews/sre-agent/issues/92)). The
[reports of failures](https://github.com/anthropics/claude-ai-mcp/issues/410) are from June.
When the sign-in expires, Claude drops the tools without saying so in the chat.

**Decided with the user** (2026-12-27; these win over the points above)

- **The login there is gets Managed OAuth**, not a second Access application: one list of
  emails. The previews' login first; the live one once the trial has worked.
- The MCP messages are written by hand (`worker/mcp.ts`), at `/api/mcp`.
- Claude stays signed in for a month, if Cloudflare allows it.
- Only Claude's callback, `https://claude.ai/api/mcp/auth_callback`, is allowed.

## C. One app: your week

Done, 2026-12-28; `decisions.md` says how it works. What follows is the plan as it was.

The app is one thing, the week: recipes are where meals come from, the grocery list is
what the week still needs. The screens share their data today but don't mention each other.

- **Opens on the plan**, which is also the first tab.
- **Each planned meal says what is left to buy** ("3 to buy", "all bought"); a tap shows it.
- **Recipe cards say when they are planned**, and recipe names on the grocery list open
  the meal.
- Fewer repeated actions on the plan ("+ add a meal", "+ add an extra" on every day).
- Mock-ups first; the user chooses from pictures.

**Where.** The tabs are in `src/ui/Shell.tsx`, the routes in `src/router.tsx` (`/` is
the plan, `/recipes` the recipes), the "next week" heading in `src/routes/planner.tsx`. Lines
on the grocery list are added up across meals (`src/lib/grocery.ts`), so what one meal
still needs has to be worked out: a new function in `src/lib`.

**Decided by the user** (2026-12-28, from mock-ups; the local branch `mockups/one-app`)

- **The plan**: each meal is a ticket with a dashed stub that says "3 to buy", or is stamped
  "all bought". Names wrap instead of being cut. One "+" under each date, which opens the
  recipe picker ("Not a recipe? Add an extra" is in it). "Clear plan" is at the bottom.
- **A tap on the stub** opens a small sheet: the meal's ingredients, what is missing first,
  each to tick as bought or "have it", with ways on to the meal and the grocery list.
- **What a meal still needs**: an ingredient is bought when the ticks cover everything planned
  up to and including that meal's day. "Is its line struck through?" isn't enough: a later
  meal that needs more opens the whole line again, and tomorrow's stew said 10 instead of 3.
- It doesn't depend on the phone's day range. Things "to taste" count, as on the list.
- **Ticking in the sheet covers what is needed up to that meal.** If later meals need more,
  the line stays on the grocery list with its full amount, as it does today.
- **Recipe cards** have the day on their tape ("Fri 1").
- **The grocery list**: "resolved from 9 meals" opens into the meals, and each opens its
  meal. Names inside the lines are not links: the line is the "bought" button, and a wrong
  tap in the shop is worse than a missing link.
- **Nothing planned**: still the plan, with its empty days. Suggestions are step F.
- **`/` is the plan**, recipes are at `/recipes`. Old links to either stop working.
- Past days stay hidden.

Cooking mode, if it comes, is what tonight's meal opens into, not a fourth tab.

## P. Planning by Claude

[Issue #26](https://github.com/lorenzocerrone/menu-lock/issues/26): asked on the phone to add
meals for today, Claude could only say who was signed in, and clicked through the app in a
browser on a Mac instead. This needs neither households nor recipe editing, so it comes first.

**Tools**

- **Read**: `get_week` (the planned meals with their ids, days, servings and what is left to
  buy) and `search_recipes` (by time, tag and ingredient, with when each was last cooked; the
  whole recipe on request).
- **Change**: `add_meals` (several in one call), `update_meal` (servings, another day),
  `remove_meal`. Swapping an ingredient can follow. No tool clears the plan.

**Decided by the user** (2026-12-28)

- Meals the user names are added straight away, and Claude says what it added. When Claude
  chooses, it suggests first. Removing a meal is the way to undo.
- "Last cooked" is included. The history is nearly empty at first.
- "Today" is the day in Zurich: a request from Claude carries no date.
- Not now: usual servings, dislikes and time limits (they can be told to Claude); lunch or
  dinner on a meal (it changes the plan's screen); showing in the app that Claude added a meal
  (step E).
- Nothing stored changes shape, so the user may start using the app meanwhile. From then on,
  what is stored must stay readable.

**Decided with the user before building** (2026-12-28; these win over the points above)

- **The whole recipe is a tool of its own**, `get_recipe`. `who_am_i` goes.
- **Never the same recipe twice on one day through Claude**, also when asked: a repeated "add it
  again" would double it too. More food is more servings. The server checks and adds in one
  step. A repeat that arrives after the meal was moved or removed does add it again.
- **While the household is empty, the changing tools refuse** and say to add something in the
  app first. Letting Claude's meals in and merging the first phone's plan later would let phones
  bring back what Claude had removed.
- **Nothing more than 4 weeks ahead**: the plan shows every day up to the last meal.
- **If one meal of a call can't be added, none is**, and the answer names every problem.
- **Extras on a day** are shown, and can be moved and removed, not added.
- A day is a date, "today" or "tomorrow".
- **MCP stays at 2025-11-25.** 2026-07-28 drops the handshake; Claude falls back for servers
  that don't offer it.

**Pull requests**: 1. the reading tools; 2. the changing ones. Both done, 2026-12-28.

**Where.** The tools are in `worker/mcp.ts`, which gets only the request and the email:
`handle.ts` must give it a way to the household. Reading and applying a batch are in
`worker/household.ts`, the second inside `webSocketMessage`. `mealNeeds` (`src/lib/needs.ts`)
says what is left to buy, `src/lib/filters.ts` filters recipes, `src/lib/history.ts` and the
`meals` table have what was cooked.

**To get right**

- **A change is an ordinary batch of `Edit`s on the same path as a phone's**, so the phones,
  the history and the purchases stay in step. That path becomes a method both can call.
- **A repeated call must not add a meal twice.** Phones have the batch id for this; a tool
  call has nothing like it. An idea, not tried: say so when that recipe is already on that
  day, and add it again only when asked to.
- **An empty household takes the plan of the first phone** (`first`, while `rev` is 0). A
  change from Claude before that would make the phone lose its plan.
- The stored plan still has the past two weeks, which `get_week` must not show as coming.
- Mark the reading tools `readOnlyHint`. Refuse unknown recipes and unreadable days with a
  message Claude can act on.
- Each preview has its own empty household, so a preview is the place to try the tools.

## D. People and households

**The names were first**, 2026-12-28. **Several households: started 2026-12-30**, when someone outside
the household wanted to try the app. `decisions.md` says how both work and the README how the list is kept.

**Decided by the user** (2026-12-30)

- **Everyone is in exactly one household at a time**, and nobody is in none. Someone who can sign in but
  isn't on the list gets nothing, and is told so.
- **A household has a private id and a name that is shown.** The id is what its data is stored under: it
  never changes and is never shown. The user's own is "home".
- **Everything is per household**: plan, grocery list, recipe changes, hearts, history, cooking, and any
  numbers made from them. Only the recipes in the repo are for everyone, with the author they name.
- **Neither ever sees anything of the other**, names included.
- **The list stays by hand in Cloudflare**: no sign-up, no invitations. It also says which households there
  are, so that a typo can't open an empty one, and in which time zone each is.
- **When someone is moved to another household**, their phone puts what it had aside instead of
  dropping it, neither shows nor sends it, and says so once. If the move was a mistake, it is still there.
- **Their hearts and history stay with the household they left**, which then shows their id, not their name.
- **The Household page says what it is called and who is in it.** A new household sees the shared recipes, an
  empty plan and a short welcome.

**Pull requests**

1. The server: the list, each household apart, and an app that shows another one gets nothing. Made;
   `decisions.md` says how.
2. The phone: it remembers which household its data is of, says so when it asks for anything, and
   changes over when that person was moved. Made; `decisions.md` says how.
3. What people see: the Household page, the welcome, the notice after a move; and the README's steps for
   adding someone. Made; `decisions.md` says how.

## E. Household recipes

Today the recipes are built into the app and the server. They become two layers:

- **Shared recipes** stay in the repo, with their checks and review. Every household sees
  them; only the user changes them.
- **Household recipes** are stored with the household and sent to its phones, which keep
  them for offline use.
- **Changing a shared recipe makes the household's own version of it**, under the same id,
  so planned meals and history follow it. It remembers the original and can go back.
  Later fixes to the original don't reach it: merging the two would be hard to get right
  and harder to understand.
- A change for one meal only stays what it is now, on the planned meal.
- **Ingredients**: the shared dictionary, plus a household's own entries. The rule that
  every recipe line names an entry stays, since adding up the list depends on it.

**Editing, through Claude or another AI app**

- Tools, beside those of step P: add or change a recipe, see its history, go back to a version, hide it.
- **Every edit keeps the whole recipe as it was**, with the date, the person and a line on
  what changed. The person comes from the login, never from what the AI says.
- **Going back makes a new version** that equals the old one, so nothing is ever lost and
  going back can be undone. Removing a recipe is a version too.
- An edit says which version it started from, and is refused if there is a newer one, so
  two people can't overwrite each other.
- The app shows "changed by … on …" and the history, to read. Going back from the app can
  come later.

**What has to be right**

- **One bad recipe must not stop the app.** Today any mistake in any recipe does, on
  purpose, because the repo's checks catch it first. Household recipes are checked when
  they are saved, and one that can't be read later is left out and reported.
- **The repo can't see household recipes**, so its checks can't warn that a change to the
  dictionary breaks one. From here on a shared ingredient is never removed or renamed, and
  its unit and piece size never change.
- **A household's new recipes and ingredients get ids that can't be shared ones.**
  Otherwise a shared "tacos" added later would be taken for the original of theirs.
- **Recipes and ingredients reach a phone before the plan that names them.** A phone drops
  a meal's change when it doesn't know the ingredient.
- Recipes are sent when they change, not with every tick.

In the code: `src/lib` already takes the recipes as a parameter. The screens and the
server read a fixed `DATA` (about 25 places); they get "the shared ones plus this
household's" instead. That is done by itself first, with nothing new to see.
`src/dataset.ts` builds `DATA` and `loadData` in `src/lib/data.ts` checks it, all or
nothing. `readChange` in `src/lib/planCodec.ts` is what drops a change with an unknown
ingredient. The checks and the steps of the `add-recipe` skill are the model for the tools.

**Decided by the user** (2026-12-28)

- **Asking before saving**: Claude shows a new recipe, or anything it had to guess, and waits
  for a yes. An exact change the user asked for is saved straight away, and Claude says what
  changed. "Make it for 4" gets the question "once, or for good?": a recipe's servings also
  count for planned meals without their own number.
- **Shared ingredients can't be changed by a household**, only added to.
- **A removed recipe is hidden**, from the list and the picker. Meals already planned keep
  working, with their shopping. For a household's version of a shared recipe, Claude asks
  whether to hide the dish or go back to the original.
- **Pictures**: a household's version keeps the original's, a new recipe has the placeholder.
  The recipe's page says "Your version · changed by … on …"; the cards stay as they are.
  Mock-ups first.
- **The history is never thinned out**: a recipe is about 1.3 KB.
- **No backup** (step S). Instead, **the recipes that turn out well become shared ones**: the
  user has them committed to this repo, with the `add-recipe` skill. The app needs no button
  for it, but a tool must give the whole recipe, with any ingredients of the household's own.

**Agreed with the user before building** (2026-12-28; these win over the points above)

- **Ids** of a household's own recipes and ingredients end in something random (`tacos-k3f9`). The
  hyphen keeps them apart from shared ones, the ending from each other.
- **A household recipe that becomes a shared one keeps its id** (`tacos-k3f9.json`; the check
  on ids must then allow it), and so do its ingredients. Planned meals and the meal history follow by
  themselves. **Its old versions don't come along**: a shared recipe needs no history of versions.
- **What is stored about a person is their id**, never the email or the name; someone who has left
  shows as their id. It comes from the login.
- **The server says what changed**, by comparing the versions. Claude doesn't write that line.
- **Own ingredients** are saved only together with a recipe that uses them, and never change. A
  mistake in one: Claude adds a corrected one and changes the recipe to use it.
- **When a recipe's servings change for good**, the amounts set by hand on planned meals are
  converted in the same step (issue #44; since then the amounts also stay right when a commit changes them).
- **A shared recipe the household never changed can be hidden too.**
- **An ingredient for one meal only** is changed in the app, as now. Claude says so, so that it
  doesn't change the recipe for good instead.
- **Adding to the grocery list through Claude is not part of E** (see G).
- **Shared recipes are never deleted or renamed** either, like shared ingredients. A test guards the
  ingredients' keys, units and piece sizes.

**How** (the plan the user agreed to; check it against the code when building)

- **Stored**: a table with a row per version, only ever added to: recipe, version, time, person,
  what changed, hidden or not, and the whole recipe. "The original" is a row without a recipe.
  A second table has the household's own ingredients. Nothing stored today changes.
- **Sent** in an optional field of the `state` message, so recipes and plan arrive together:
  all current recipes, without their history, when one changed or when a phone connects with an
  older copy (it says which it has in the address), never with a tick. **Never as a new type of message**: the app
  takes any type but "refused" for a plan, and fails (tried).
- **Kept** on the phone under a storage key of its own, read before the plan.
- **Read** one by one and leniently: a recipe that can't be read is left out and reported, and a
  version of a shared one falls back to the original. Nothing is deleted. **Saved** strictly.
- **Tools**: `get_recipe` (also the whole recipe as it is sent back, with its version),
  `find_ingredients`, `change_recipe`, `recipe_history`, `restore_recipe` (0 is the original),
  `add_recipe`, `hide_recipe`. An old version is refused with who changed what; the same call twice
  counts once.
- **After a deploy the household can run the old code for up to five minutes**
  ([Cloudflare](https://developers.cloudflare.com/changelog/post/2026-10-30-durable-objects-deferred-code-updates/)):
  a tool that finds it so says "try again in a minute".
- Claude's documentation doesn't say when new tools appear in it: the connector may have to be
  connected again. The user tried the tools of 3 in the Claude app: they work (2026-12-28).

**Pull requests**, each safe to put live by itself:

1. The screens and the server stop reading the fixed `DATA`. Made; `decisions.md` says how.
2. Storing the recipes with their versions, sending, keeping and reading them. Nothing can make one
   yet. Made; `decisions.md` says how.
3. Through Claude: change a recipe, see its history, go back. Made; `decisions.md` says how.
4. Through Claude: new recipes, own ingredients, hiding. Made; `decisions.md` says how.
5. What the app shows, after mock-ups. Made; `decisions.md` says how.

**Once there are household recipes, don't go back further than 2.** Tried: the server before it
deletes no meal, but forgets that their own ingredients were bought, and records their meals in the
history with the id for a title.

## G. Groceries by Claude

Built, 2026-12-29; `decisions.md` says how it works. `get_week` showed what is to buy only meal by
meal, so Claude had to add up the onions of three meals itself, and it couldn't put anything on the
list.

**Tools**: `get_groceries` (the list as the app shows it), `add_groceries` (one or more items that are
for no day) and `remove_grocery` (one of them).

**Decided by the user** (2026-12-29)

- **An item is on the list by itself once.** Adding it again sets its quantity ("2 l of milk" makes
  it 2 l), and without a quantity changes nothing. What meals need is counted besides.
- **Items the person names are added and removed straight away**, and Claude says what it did. Items
  that Claude chooses it suggests first, and it asks before removing several.
- **The list covers everything planned**, or the number of days asked for.
- **What a meal needs can't be removed**: the answer says which meals need it.

**Not now**: Bought and Have it (a mistake would end up in the purchase history), what was bought
before (see "Buying suggestions" under Later), and adding an extra to a day.

## M. One meal by Claude

Built, 2026-12-29; `decisions.md` says how it works. "No onion on Thursday", "tofu instead of the
chicken tonight": Claude had to send the person to the app, and could change the recipe for good by
mistake.

**Tool**: `change_meal`, with one or more changes to a planned meal: leave out, swap, set the amount,
add, put back.

**Decided by the user** (2026-12-29)

- **Claude may use something that is not in the dictionary**, as the app allows, but only if the person
  named it and nothing in the dictionary is the same thing.
- **Amounts are for the servings planned**: "300 g on Thursday" is what is on the table on Thursday.

## K. Cooking mode

Designed with the user on 2026-12-29. Made: steps with details in every shared recipe, Claude's recipe tools taking them, the cooking screen, and the tools to run it by talking to Claude. The mock-up, which can be clicked through:
[Cooking mode for menu.lock](https://claude.ai/artifact/WvJDCUMCeEXVVHFiLr8Svj) (private to the user).

**Decided by the user** (2026-12-29)

- **The app is on a tablet or a computer, and Claude on the phone.** So the screen shows the step, and
  is designed for that size first. It works on a phone too.
- **The steps are a tree** (the user, after trying it): cards for what can be done now on a phone, a map beside one
  large step on a wide screen. Before that, one step filled the screen, with Next and Back.
- **Done instead of Next**: each step is marked by itself, in any order the tree allows.
- **One dish at a time.** Several at once is for later, and what is stored must leave room for it.
- **A timer never starts by itself, and is quick to change**: a minute more or less with one tap, before
  it starts, while it runs and when it is done.
- **It opens from a "Cook" button on the recipe's page.** Opened from a planned meal, it has that meal's
  servings and changes.
- **A forgotten session ends** at the end of the next day, or when another dish is started.
- **Steps and timers work offline**, like the plan. Claude needs a connection.
- **It comes after M and before F.**
- **The recipe format should be complete, consistent and elegant now**: changing it gets more painful
  with every recipe. So tools and what can overlap are in it from the start.
- **snake_case** for the names of fields.
- **The checks are not strict about steps**: only what can't be right is refused. How to write a good one
  is advice, in the `add-recipe` skill.
- **A cooking session is the household's**, like the plan: the recipe, the planned meal it is for (with
  its servings and changes), the steps that are done, and the timers by name with the time they end. A tap and a tool
  make the same change, and every screen follows.
- **Other screens show a thin strip**, "Risotto · 3 of 10 done · 4:10 left", that leads back to it.
- **A finished timer rings until it is tapped**, only where the cooking screen is open. One tap mutes the
  sound there; the strip and the screen still show it.
- **Saying when to start a preparation** comes after the basics
  work in the kitchen, and can be switched off with one tap.

**Proposed**, in the mock-up or beside it

- **It opens with everything to get out**, and that list can be opened again.
- **Plain-text steps work too**, without ingredients or a timer.
- **Tools** (made): `start_cooking`, `get_cooking`, `mark_step`, `set_timer`, `stop_timer`, `finish_cooking`. They name what
  it becomes ("step 5 is done", "4 minutes left"), never "next" or "2 more", so that a repeated call does
  nothing. Answers can be read aloud: the step with its amounts, and the timers.

**A step** is plain text, or text with details, all optional: the ingredients it uses (a share of one, not
an amount), tools, the oven's temperature, time (with a range, whether it is hands-off, and a name for the
timer), what to look for, how long the result can wait, and the preparation it is for (ragù, béchamel). Steps of one preparation go in order,
and preparations can overlap; a step without one waits for everything before it, and what comes after
waits for it. When to start each preparation is not written but worked out from the times and
from how long each can wait ("the béchamel, in about an hour"). That belongs to the screen, and so does
saying when to turn the oven on, about 15 minutes ahead. `src/lib/schema.ts` has the fields, the
`add-recipe` skill how to use them.

**To get right**

- **A phone that hasn't opened the app since 2026-12-29** leaves out a household's recipe with detailed
  steps, until it has. The user knows.
- **A recipe changed while it is cooked** may have other steps.
- **Timers**: store when they end. A page rings only while it is open, so keep the screen on (the Screen
  Wake Lock works in home screen apps since iOS 18.4). Claude can't speak up when one ends.
- **The recipes need editing, not only converting**: many steps hold several actions or two times, and
  some leave one out (the risottos add hot broth that no step heats). The user reviews each.

**Pull requests**, as proposed: 1. reading steps with details (made); 2. `change_recipe`
and `add_recipe` taking them, with the first three recipes (made); 3. the session and its screen (made); 4. the
tools for it (made); 5. the other 36 recipes (made, all at once: the user, 2026-12-29).

**Open questions**

- Does Claude's voice mode use these tools well enough? Try it first: have it read out a recipe with
  `get_recipe`, step by step.

## R. Recipes in the app

Until now only an AI app could change a recipe (step E). The user asked for it in the app too
(2026-12-30). The server already had what it takes: versions, their history, and refusing a change
made from an old one. The mock-ups are the user's "Managing recipes in menu.lock" design.

**Decided by the user** (2026-12-30)

- **Shared recipes can be edited too**: that makes the household's version, as through Claude.
- **Deleting is hiding**: nothing is erased, and planned meals keep the recipe.
- **It needs a connection.** A form keeps what was typed, but nothing waits to be sent: that would mean
  merging two people's changes days later.
- **A step's text, time and ingredients can be edited.** Its other details (preparation, tools, oven,
  until, hold) are shown and kept, and can be cleared; Claude can redo them.
- **"Reset" erases everything for everyone**: the plan, the grocery list, what is being cooked, and the
  household's own recipes, versions and ingredients. **The history stays** (meals cooked, things
  bought), and is deleted by an action of its own. Both ask for a typed word, as neither has an undo.
- **Anyone in the household may reset. Claude may not**, nor delete the history.
- **Both are on a new page, "Household"**, linked from the top of the main screens, with the deleted recipes.
- **A phone that was offline during a reset**: its changes from before it are dropped, and it says so.

**What a reset has to get right**

- The last two weeks of cooked meals are only in the plan: they go into the history first.
- It stores an empty plan with a higher `rev`, never no plan: at `rev` 0 the next phone sends its own
  as the household's, and undoes the reset.
- It is the one exception to "the tables of recipes are only ever added to".

**Pull requests**

1. Deleting, bringing back, and going back to a version or the original. Made; `decisions.md` says how.
2. Selecting several and deleting them, all or none. Made; `decisions.md` says how.
3. The Household page with both resets. Made; `decisions.md` says how.
4. The form that edits a recipe. Made; `decisions.md` says how.
5. New recipes and new ingredients. Made; `decisions.md` says how.

## F. Likes and sorting

- **A heart, on or off, per person** (the user wants it very simple). Something finer can
  come later.
- **"Cooked 6 times, last in October" belongs to the household**, from the history.
- Sort by most cooked, liked by both, not cooked lately. Simple rules that can be
  explained. Nothing about one household is shown to another.
- **`get_history` for Claude**: what was cooked on which day, how often, and with which changes
  ("what did we eat last week?"). Today it sees only when each recipe was last cooked. It is part
  of this step because both read the history.

**Where.** `src/lib/filters.ts` filters and doesn't sort; the page is
`src/routes/recipes.tsx`. An `Edit` doesn't say who made it: for a heart, the server has to
add the person from the login. Hearts must work offline like everything else shared.

**Decided** (the user, 2026-12-30): people see each other's hearts, by name. Sorting is a choice in the
filter sheet. "Most cooked" waits until there is more history: it starts with hearts and "not cooked
lately".

**Pull requests**

1. Hearts. Made; `decisions.md` says how.
2. Sorting (liked first, not cooked lately), and `get_history` for Claude. Made.

Left for later: "cooked 6 times" and "most cooked", once there is more history.

## Opening it to others

The user loves the part where an agent and the app work on the same plan, and wants to offer it without the risk
and burden of holding other people's data. An agent and a page can only share a live plan if some server
holds it, so the question is whose server. First it is the person's own computer (L), later perhaps their own
Cloudflare account (H), and never the user's.

**The first release is a trial** (the user, 2026-12-30): good enough to try, not complete. The user plans mostly on
a phone, and finds the computer fine for this.

- **In it**: L, W, and a way to send a plan from one to the other.
- **Not in it**: live sync with the phone, sharing a live plan between people, accounts.
- **Feedback without tracking anyone**: a link in the app, what GitHub counts, and asking a few people whether they
  still use it in the second week.
- **What would follow from it**: "I want this live on my phone" or "my partner on it" leads to H. Silence means stop.

**Order, proposed** (to discuss with the user)

1. **Try the program** (the first pull request of L), as whether it runs outside Cloudflare is the biggest unknown.
2. **The guest version** (W), with opening a plan from a link.
3. **The rest of L**, with "send to my phone". Then show it to people.
4. **H**, if the feedback asks for it.

X depends on none of these and is small. It is for the people the user already hosts, so it can come at any time.

**Looked at and dropped** (2026-12-30): a connector on the internet that keeps nothing (an agent couldn't see
what changed on the phone); a live plan behind a secret link (the user wasn't convinced: the link is the only key, and
it means holding strangers' plans).

## L. On a computer

A small program on Windows, macOS or Linux keeps the plan in a file, shows the app in the browser at a local
address, and gives an agent its tools. A change made by either shows in the other at once.

**Agreed with the user** (2026-12-30)

- **A normal program first**, started with one command. It opens the app and offers the tools, and works without any
  agent too. A one-click install for Claude's desktop app is a thin wrapper around it, so nothing depends on Claude.
- **For any agent that can run a local MCP program**, Claude first. No account, and nothing is sent to the user.
- **The tools are the ones there are**, own recipes included: strangers will want theirs on the first day.

**To get right**

- **It has to run outside Cloudflare.** `test:server` starts our server locally with `wrangler dev`, which is a tool for
  developers. Either Cloudflare's runtime is shipped along, or `worker/household.ts` gets another place to
  store under it. Its rules stay the same code.
- **The wrapper for Claude** is an [MCP bundle](https://claude.com/docs/connectors/building/mcpb) (`.mcpb`), which brings
  Node to run it. The command alone needs Node on the computer, unless the program brings its own.
- **Linux** has the command. Claude's desktop app wasn't confirmed for it.
- **Agents behave differently**: the tools were written for Claude and tried with it. Another may ask less before it changes
  something. Try each before saying that it is supported.
- **One program, however many use it**: each agent starts its own, and two of them must not write to one file.
- **Only this computer may reach it.** Any website can send requests to a local address, so check `Host` and
  `Origin`, and listen on this machine only.
- **There is no login**: one made-up person, as `NO_LOGIN` does for the tests. Never let that way in reach the live app.
- **Updates must not lose anyone's plan**, and must still read what an older one stored. A file that can be
  copied is the backup.

**Pull requests**, as proposed: 1. a trial, not for release: the program runs by itself, an agent changes the plan and
the open page shows it, Claude's desktop app can install it, and one other agent can use it; 2. the program as it
should be; 3. sending to the phone (W has the other end); 4. the wrapper for Claude, and how to install both.

**Open questions**

- How do people get the program: through npm, or a download that needs nothing else?
- Which other agent is tried first?
- What does the Household page show here, where there is one person?

## W. Guest version

The app for anyone, without an account: the plan, the grocery list, the recipes and cooking mode, on one
device. No agent. It is also where a plan made on a computer goes to be used in the shop.

**Agreed with the user** (2026-12-30)

- **A site of its own, of static files only.** Cloudflare serves those free and without a limit, so it costs
  nothing however many people use it. The household's app and its login stay as they are.
- **Nothing a guest does reaches a server.** No analytics, and nothing loaded from other sites.
- **A copy by link or QR code.** The plan is in the part of the address that browsers don't send. It is a copy: a
  change on the phone doesn't go back.
- **A short privacy page**: plans stay on the device, Cloudflare handles visitors' IP addresses, and how to
  reach the user.

**To get right**

- **It is the same app, built without a server**, not a copy of it. That build must not look for the live list or the
  login (`src/main.tsx` starts both), or say that it is offline.
- **Changes wait for a server** (`waiting` in the store). Without one they would pile up for ever.
- **What only the server does today**: the names behind the hearts, the history and "last cooked", and every change to
  a recipe (`/api/recipe`). Each is hidden, or done on the device.
- **A copy needs the recipes it uses.** `planCodec.ts` still reads and writes what plan links held, but a household's
  own recipes were never in them. A recipe is about 1.3 KB, and a QR code holds under 3 KB, so several
  own recipes may not fit: a link or a file then.
- **Opening a copy never silently replaces a plan.** It says what will change and asks. Meals have ids, so it can add
  what is new; one removed on the phone could come back with an older copy.
- **A link can come from anyone**: read it as strictly as what a phone sends to the server.
- **A browser can lose it.** Safari may clear a site's data after about a week without a visit, unless the
  app is on the home screen. Say so.
- **The deploy must not carry the household's Worker**, its database or its list of people.
- Security headers, which the app doesn't have yet.

**Open questions**

- Can guests edit recipes? Proposed: not at first; later, on the device.
- What makes the QR code? It is a new library, or code of our own: ask the user.
- What is its address, and which contact address goes on the privacy page?

## H. Host your own

**Waits for the feedback on the trial.** Everything, with sharing and an agent on the phone too, on someone's own free
Cloudflare account. They are responsible for their copy, and the user never sees its data.

**Agreed with the user** (2026-12-30): the login stays Cloudflare Access, which each copy sets up for itself.

**To get right**

- **It must be easy**, or only technical people get the best part. Start with a trial: set up a second copy in an empty
  account, and note every step a person has to do by hand. An agent may be able to do much of it. Not tried.
- **The user's own settings are in the code**: `ACCESS_TEAM` and `ACCESS_AUD` in `wrangler.jsonc`. A copy must
  be able to set its own and still take updates without a conflict. "home" is in Zurich unless the list of
  people says otherwise: the guide must say so.
- **The guide is for someone who has never used Cloudflare**: the account, the login, the list of people,
  Claude, updating, and removing it all again. The README's steps are the start.
- **What is stored must stay readable for copies that update rarely**, as for a phone that was offline.
- **Someone else tries it from scratch** before it is called done.

**Open questions**

- Does Cloudflare's "Deploy" button work with this Worker, its database and its required secret? Try it.
- How does a copy get updates: a fork that is synced by hand, or something simpler?
- Can a plan from L move into it?
- A company that hosts open-source apps for people (PikaPods, for example) could run copies for those who can't.
  It would need a version that runs outside Cloudflare, and L may bring that closer.

## X. Delete a household

"Reset" keeps the history, and a household that nobody is in keeps its data. Someone who leaves should
be able to have it all gone.

**Agreed with the user** (2026-12-30): the people the user hosts are told what is stored and that the user could
technically see it, and it is deleted if they ask.

**To get right**

- **Everything goes**: every table, the history and what was set aside too. Cloudflare's restore points may keep it
  for up to 30 days more; say so.
- **A phone that was offline must not bring it back**: at `rev` 0 the next phone's plan becomes the
  household's. The id is still never used again.
- **Phones keep their last copy**, which the server can't erase.

**Open questions**

- Who does it, and where: the user by hand, or a person on the Household page? Proposed: by hand, as the
  list of people is.
- What about one person who leaves a household that stays: their hearts, and their id on recipes and resets?

## One version, on Cloudflare

The user chose this on 2026-12-27, after first keeping a static version up to date
alongside. With the plan in the link in one version and on the server in the other, every
rule about links, startup and clearing would have existed twice.

- **The copy on GitHub Pages is frozen.** It stays online, with its links working, and
  gets no new recipes or fixes.
- **The plan is no longer in the address.** An old link just opens the app. If sending a plan to someone is missed, "share a copy" can be added later.
- Each phone keeps its own copy of the plan and a queue of unsent changes, for the shop
  with no signal. The server has the final say.

## Phase 1: private hosting

Changes where the app lives, not what it does. The repo is public, so the recipes are
too: the login is there for the household data that arrives in phase 2.

- Serve the build from a Cloudflare Worker, with Cloudflare Access in front and a short
  list of allowed emails. Set Access up **by hostname**: the one-click Worker setting
  [blocks WebSockets](https://developers.cloudflare.com/workers/configuration/cloudflare-access/).
- Cover every address, including `workers.dev` and previews (public by default).
- Session length: one month, the maximum. The default is 24 hours.
- **Expired login.** The service worker serves the cached `index.html`, so the login page
  may never appear. Add "Sign in again", a link to an address the worker doesn't cache.
- **Manifest.** Browsers fetch it without cookies, so Access would block it: turn on
  `useCredentials` in `vite-plugin-pwa`.
- **Previews.** One per pull request with
  [`wrangler preview`](https://developers.cloudflare.com/workers/previews/), which gives
  each its own Durable Object data. Not version URLs: Workers that implement a Durable
  Object don't get them. These replace the `gh-pages` previews.
- **GitHub Pages** keeps a frozen copy (above).
- Test on an iPhone from the home screen: first login, expired login, update, offline.

## Phase 2a: one live list

Done; how it works now is in `decisions.md`. This and the other phases are kept for their
reasons.

- One Durable Object per household holds the plan, extras and ticks, and pushes changes
  to connected phones. One household for now, but its data is stored under a household id.
- **Meals and extras get stable ids.** Today they are addressed by date and position,
  which breaks when two people edit at once or offline changes are replayed.
- **Phones send small changes that are safe to repeat**: "add meal <id>", "set ticked",
  never "toggle" and never the whole plan. The server applies them with `src/lib`.
- **Offline**: changes wait on the phone and are sent when it is back online.
- **The day range stays per phone; the ticks are shared.** So a tick is not deleted
  because its line is outside one phone's range. Each phone
  works out whether a tick covers the amount it is showing. A tick is dropped for good
  only when nothing from today on needs it.
- If the plan needs more than was ticked, the whole line comes back with its full amount,
  as now.
- The link stops being the plan (above).
- "Today" is the phone's date, not the server's.
- From here on there is real data: the "no users, no migrations" rule in `CLAUDE.md` ends.

## Phase 2b: Bought and Have it

- Each line has two buttons. Both clear it; only "Bought" saves a purchase.
- **What a recipe needs** stays on the list, struck through, until the meal is past.
- **An extra** leaves the list, and the plan's extras, as soon as either button is tapped.
  A short "Undo" brings it back and removes the purchase.
- **A line with both** loses its extra part and stays struck through for the recipe.
- **An extra on a day** ("salmon on Friday") stays struck through until that day has
  passed, like a recipe's ingredients, so it doesn't vanish from the plan.
- Purchases are their own records (item, date, amount), separate from the ticks, so
  they outlive the meal.
- Add a Household aisle, with dictionary entries for the usual things, **before** history
  starts: otherwise "toilet paper" and "loo roll" get separate histories.

## Later

- **Buying suggestions.** Compare the days since the last purchase with the usual gap. Based
  on extras, since recipe ingredients follow the plan, not a habit. A few at most, only
  after several purchases, and either person can dismiss one.
- **Prices and receipts.** An optional rough price per shopping unit in
  `data/ingredients.json` ("about 60 francs"). An agent reads a receipt photo and shows
  its matches for approval before saving; approved matches are remembered. Real prices
  go in the database, with date and shop.
- **Spending view.** One screen. Per-item charts can follow.

## Public accounts, maybe

Discussed with the user on 2026-12-30 and put off: L, W and H give most of it,
without holding strangers' data. What was settled, if it comes back:

- **A private account is a household of one**; sharing is inviting someone into it. Claude is there from the start.
- **On a site and a Cloudflare account of its own**, on the free plan, with at most 20 households at first, by invitation.
- **Google is the only login at first**, for the app and for Claude. Try that first: it is the biggest unknown.
  Our server decides who gets in, as Google only says who someone is.
- **Members are admins or not, and at least one is.** Only admins invite. People manage their own profile
  and household in the app.
- **A small central database** for people, households and who is in which (proposed). Each household keeps its own.

**The GDPR is followed to the letter, from the first account** (the user). At least: a privacy page with the user's name
and contact, download and deletion of one's data, storage in the EU, a data agreement with Cloudflare, a record of
what is processed, a plan for a breach (72 hours), and a review of the login. An operator outside the EU who offers it
to people there very likely also needs a paid representative in the EU (Article 27). This is not legal
advice: a privacy lawyer looks at it before launch.

**Further off: improving each other's recipes**, which interests the user most: offer another household a change, with the
reason, and try it once on a planned meal before keeping it. It needs neither public listings, votes nor comments.
A copy by link (W) that holds one recipe would be a start.

## Cooking, later

Cooking mode itself is step K. After it:

- **Several dishes at once**: each with its own step, timers together.
- **Meal scheduler**, last: several recipes worked backward from the time to eat. It needs to know which
  steps are hands-on and which only wait. Hands-on steps can't overlap, two oven temperatures give a
  warning, and a late step moves the rest.

## Left out

Pantry tracking: it drifts out of sync. "Have it" clears a line and keeps no stock.
