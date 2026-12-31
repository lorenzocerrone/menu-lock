# menu.lock: agent guide

A phone-first web app for households that cook at home: a **plan** for the coming days
(what it opens on), the **recipes** it is made from, and the **grocery list** resolved from it. The household shares one live plan:
a small server (`worker/`, a Cloudflare Durable Object behind an email login) holds it, and
every phone shows it, changes it, and keeps working without a connection.

It is a TypeScript rewrite of the Rust proof of concept `lorenzocerrone/cooking-rs`.
**`docs/REWRITE_PLAN.md` is the brief**: the rules that must be exactly right (§5), the
parity checklist (§6), the phases (§8). Read the section you are working on before you
start. `docs/decisions.md` records what was decided and where the project stands; update
it at the end of each phase and whenever a decision is made.

**`docs/ROADMAP.md` is what comes next** (meal history, one app, households, their own
recipes) and wins over the rewrite plan where they disagree. This file describes the
app as it is now; update it in the pull request that ships a step.

**Don't follow the roadmap blindly** (the user, 2026-12-27). Before each step, follow its
"Starting a step": check that the direction is still right and that there is enough to go
on, then discuss the plan and the open questions with the user **before** writing code.

## Commands

- `npm run dev`: dev server.
- `npm run check`: Biome + `tsc` + Vitest. **Run before every commit.** Takes seconds.
- `npm run format`: apply Biome's formatting and safe fixes.
- `npm run e2e -- --trace off`: Playwright flows against the production build.
- `npm run shots`: build and screenshot every screen into `shots/` (phone + desktop,
  light + dark). **Run after any visual change and look at the images.** New screen:
  add it to `SCREENS` in `scripts/shots.ts`.
- `npm run build`: production build: the app into `dist/`, the server into `dist-worker/`.
- `npm run test:server`: the server for real, on this machine (`tests/server/`). Build
  first. `npm run dev:server` runs it by itself, with a made-up person instead of a login.
- `npm run deploy` / `npm run deploy:preview`: what Cloudflare runs after a push (see the
  README). Not needed by hand.
- `npm run schema`: regenerate `schema/*.json` after changing `src/lib/schema.ts`.
- `npm run published`: after adding a recipe or an ingredient: adds it to `data/published.json`, the
  list of what can never go or change, because a household's own recipes may use it.
- `npm run people`: check a list of people (`people.json`, never committed) before it goes
  into Cloudflare.
- `npm run art`: redraw the illustrations after changing `scripts/art/`: `public/images/*.svg` and `src/ui/drawn.ts`.
- `npm run icons`: regenerate the icon PNGs after changing `public/icons/icon.svg`.

`npm run check` also validates every file in `data/`. Its messages name the file and the
ingredient line; fix the data, not the check.

In cloud sessions Chromium is pre-installed: never run `playwright install`.
`@playwright/test` is pinned to the version that matches it.

## Layout

```
data/            ingredients.json (the dictionary), recipes/<id>.json, published.json (generated)
public/          images/<id>.svg (a dish each), images/art.svg (ingredients, items and tools; generated), icons/
schema/          JSON Schemas for the data files (generated)
src/lib/         PURE logic: no React, no DOM, no clock, no store (Biome enforces it)
                 schema, data, units, dates, plan, planCodec, changes, edits, household, grocery,
                 needs, ticks, purchases, history, hearts (who likes which recipe), filters, extras, assistant (what an AI app is told),
                 planning (what it may change), mealChanges (one meal's ingredients, for it),
                 people (who belongs to which household),
                 readShared (what the server stored, leaving out only what can't be read),
                 cooking (the dish being cooked: which steps are done, which can be done now, its timers),
                 cookingTools (cooking it with an AI app),
                 scene (the picture of a step: its tool and what goes in),
                 own (the household's own recipes, laid over the shared ones), recipeChanges (changing
                 one for good, its history, going back), recipeForm (one being edited in the app), steps (a recipe's steps, their details, and the tree they make),
                 format, stored; fixtures.ts is for tests only
src/dataset.ts   the bundled data, validated and resolved once (DATA). Only what starts the app or the
                 server reads it (src/state/app.ts, worker/handle.ts, worker/household.ts)
src/state/       the store (store.ts), its one instance and hooks (app.ts), the live
                 connection (sync.ts), the login (session.ts), changing a recipe (recipeChanges.ts), a recipe being edited (draft.ts), starting over (erase.ts), storage,
                 sound.ts (a timer that is done rings)
src/ui/          reusable components: Shell, Sheet, Chip, Stepper, RecipeCard, RecipeFilters,
                 RecipePicker, DayPicker, MealSheet, MealShopping, MealChanges, ShoppingLine,
                 ExtraInput, IngredientSearch, Field, RecipeFields, LineSheet, StepSheet, NewIngredient (all of the form that edits a recipe), ItemEditor, CookingStrip, StepTree, StepActions, TimerCard, RecipeMark, RecipeDelete, Art (every drawing), StepScene, PageTitle, Stamp, Roll, Underline, Toasts;
                 styles.ts, motion.ts
src/routes/      pages: planner (`/`), recipes, recipe, editRecipe (`/recipe/$id/edit`, and `/recipe/new`), household (`/household`: the deleted recipes, both resets), deleted (`/deleted`), grocery, cook (`/cook`, cards on a phone, a map beside one step on a wide screen); the route table is src/router.tsx
src/styles/      tokens.css (every colour and font), paper.css (textures), base.css
worker/          the server on Cloudflare: handle.ts (the door), access.ts (checks the login, says who),
                 mcp.ts (the tools an AI app has: read and change the plan, the grocery list and recipes, and cook),
                 household.ts (the Durable Object: stores and sends; what a change means is
                 src/lib/household.ts)
tests/server/    the server's tests
tests/e2e/       Playwright flows (helpers.ts puts a plan on the phone); shared.spec.ts has two
                 phones and the real server, households.spec.ts two households on it, the others have no server
scripts/         art/ (the illustrations, as code) and gen-art.ts, shots.ts (`tsx scripts/shots.ts recipe cook`: only some screens), gen-schema.ts, gen-icons.ts, the one-off migration
```

To add or change a recipe, use the `add-recipe` skill (`.claude/skills/add-recipe/`).

## Rules

- **Logic lives in `src/lib` and stays pure.** "Today" and anything from the browser is a
  parameter. Every function there has Vitest tests next to it (`x.test.ts`). The UI
  formats nothing itself: every user-facing number, date and quantity comes from
  `src/lib/format.ts`.
- **The app may be in use** (the user, 2026-12-28): a change to an `Edit` or to anything
  stored must still read what is already there (a phone may be offline for days and then
  send edits made by the previous version). Ask if unsure.
- **Never make a check in `src/lib/edits.ts` stricter**: the server reads what it has stored with them,
  and leaves out what doesn't pass (the original goes to the table `set_aside`). `SHAPE` in
  `worker/household.ts` goes up only when an older server would misread the state: that one then stops
  and lets no phone in. While stopped, never answer a phone: it forgets a change that is "refused".
- **Emails never go in this public repo**, its tests, pull requests or logs. Who belongs to the
  household is the secret `PEOPLE` in Cloudflare (README); what is stored uses the person's id.
- **Never remove or rename a shared recipe or ingredient**, or change an ingredient's unit or piece
  size: plans and households' own recipes use them, and the repo can't see those. A test guards it.
- **Several households** (roadmap, step D): one Durable Object each, named by the household's id; the first is
  "home". Everyone is in one, by the list `PEOPLE`. Neither may see anything of another, names included: look
  people up with `nameOf`, `namesOf` and `isMember`, which take the household. The app says which one it shows
  (`?household=`), and the server does nothing when the login says another; an app that doesn't say is an older
  one, of "home". On a phone each household has storage keys of its own (`src/state/storage.ts`): derive every new
  key from `STORAGE_KEY`, and every address from `api()` (`src/state/api.ts`). A household's "today" is in its own time zone.
- **Closed-world ingredients in recipes**: every recipe line references a
  dictionary key (or one of the household's own), or validation fails. Its amount may be in any unit: what converts
  into the ingredient's shopping unit is added up on the grocery list, what doesn't is
  listed beside the total ("250 g + 1 ball"). Only a planned meal's changes and the
  grocery extras may name something that is not in the dictionary, kept as typed.
- **Never import `DATA` in a screen or a tool**: a household is getting recipes of its own (roadmap,
  step E). Screens read `useApp((s) => s.data)`, everything else takes the data as a parameter.
- **Household recipes** (roadmap, step E) are versions of shared ones, or new ones with their own
  ingredients (ids end in `-` and four letters or digits, `tacos-k3f9`). An AI app and the app itself can add and change them, delete (hide) and bring them back, and go back to a version. In the app (roadmap, step R) this needs a connection: `/api/recipe`, never an `Edit`. The form is `src/lib/recipeForm.ts`: what it doesn't show or wasn't touched must come back exactly as it was (a test puts every shared recipe through it). Both go through `src/lib/recipeChanges.ts`. They are stored by the server, sent in the
  `state` message and kept by each phone. Read them leniently (`src/lib/own.ts`): one that can't be
  read is left out, never deleted. Their tables are only ever added to, except by a reset, and keep the old names of fields
  (`asStored`, `prepTime`), which older phones need. A hidden one is in
  `data.recipeById` but not in `data.recipes`. What its page says about it is its `Mark` (`own.ts`).
- **Starting over** (roadmap, step R): `/api/erase`, never an `Edit` and never a tool for AI apps. Each reset has
  an id that phones send with their changes, so that those from before it don't count. The state is emptied,
  never deleted: at `rev` 0 the next phone's plan would become the household's.
- **Cooking** (roadmap, step K): the household cooks one dish at a time, `Shared.cooking`. The server keeps it in
  a table of its own, never in the plan's state. A timer is stored as when it ends. `step` is the first step that isn't done, and `ahead` has later ones that are: an older app knows only `step`. An `Edit` about it has the
  session's id, so it does nothing once another dish is cooked.
- **Hearts** (roadmap, step F): `Shared.hearts`, in a table of its own. An `Edit` about one names the person, and
  the server takes only those of who is signed in. Names come with the first message of a connection (`you`, `people`).
- **When a recipe was last cooked**: `useLastCooked`, from the server's `cooked` and the past days of `base.plan`. What a list
  of recipes shows, and in which order, is `useFound`.
- Routing is in the hash. Use `<Link to="…">`, never hand-built hrefs.
- Colours and fonts come from `src/styles/tokens.css` (Tailwind utilities `bg-paper`,
  `text-ink`, `font-mono`, `shadow-card`, `h-line`, breakpoint `wide:` = 720px). No
  hard-coded colours.
- **Follow the design rules** in `docs/decisions.md` (phase 1): paper objects on a
  grainy page, Grotesk for names and Mono for everything else, sienna as the only
  accent, the receipt, the notebook plan. Reuse `src/ui/` and `src/ui/styles.ts`.
- **State changes go through the store's actions** (`useApp((s) => s.addMeal)`), never
  around them: they are what keeps the screen, storage and the server in step. What the
  household shares (plan, extras, ticks, purchases, what is being cooked) changes only as an `Edit` (`src/lib/edits.ts`).
- **Illustrations** are drawn in `scripts/art/`, never by hand in `public/images/`. Show them with `RecipeArt`,
  `FoodArt`, `ToolArt` and `StepScene`: they fall back by themselves for what has no drawing. They are decoration: the words say it all.
- Tap targets are at least 44px; text uses `text-ink`, `text-muted`, `text-sienna` or
  `text-danger` (`text-faint` is for decoration and done things only).
- Keep the dependency list as it is. Ask before adding a library.
- No new features beyond the parity checklist unless the user asks. The non-goals in
  plan §1 are deliberate, except where `docs/ROADMAP.md` changes them.
- Commits: small, `feat(scope): …` / `fix(scope): …` / `docs: …`.
- When you find a bug, open a GitHub issue for it. Fix it in a pull request of its own that
  closes the issue, never together with a feature (the user, 2026-12-27).
- Every pull request body starts with its preview site:
  `**Preview:** https://<branch>-menu-lock.lorenzocerrone.workers.dev/`, with the branch
  name's `/` written as `-` (the user asked for this, 2026-11-14). Cloudflare builds it a
  minute or so after the push; check that the link opens.
- The app runs on Cloudflare only. The copy on GitHub Pages is frozen (the user,
  2026-12-27): nothing deploys there any more; leave the `gh-pages` branch alone.

The old repo is the reference implementation: each Rust module in its `src/` ends with
unit tests that are the spec for the logic being ported. Where it and the plan disagree,
the plan wins.
