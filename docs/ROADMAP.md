# Roadmap

What comes after the rewrite, agreed with the user on 2026-12-27. The shared grocery
list comes first: two iPhones, one live list, behind an email login. Each phase is
usable on its own, so the work can stop after any of them.

Where this and `REWRITE_PLAN.md` disagree, this wins. Until a phase ships, the app still
works as `CLAUDE.md` describes; update `CLAUDE.md` in the pull request that changes it.

| Phase                  | What it adds                                         | Done when                                                        |
| ---------------------- | ---------------------------------------------------- | ---------------------------------------------------------------- |
| 1. Private hosting     | The current app on Cloudflare, behind an email login | Both phones open it; an uninvited email is refused               |
| 2a. Shared list        | One live plan and list, with today's single tick     | A tick on one phone shows on the other, also after being offline |
| 2b. Bought / Have it   | Two buttons per line, and a purchase history         | A purchase is saved with its date, and undo removes it           |
| Cooking mode, simple   | One step per screen, screen kept awake               | A full recipe can be cooked without leaving the view             |
| 3. Agent access        | An MCP server that reads the plan and edits the list | Claude adds eggs and both phones show it                         |
| 4. Suggestions         | "You usually buy coffee about now"                   | They are right often enough to keep                              |
| 5. Prices and receipts | Rough costs, corrected from receipt photos           | The list shows an estimated total                                |
| 6. Spending view       | This month's total, split by aisle                   | One month of receipts is in                                      |

Cooking mode sits after 2b because purchase history needs weeks to build up anyway. It
needs no backend, so it can move.

## Two versions, one codebase

The user kept the static version (2026-12-27). It gives friends the app without accounts
and keeps the plan-is-a-link idea.

|                                             | Static (GitHub Pages)         | Household (Cloudflare)                |
| ------------------------------------------- | ----------------------------- | ------------------------------------- |
| Who can open it                             | Anyone                        | The invited emails                    |
| Where the plan lives                        | On the device and in the link | On the server, shared live            |
| Opening a plan link                         | Loads that plan               | Asks before replacing the shared plan |
| Purchase history, suggestions, agent access | No                            | Yes                                   |

**The rule:** the static version gets whatever works without a server, and nothing is
built specially for it. Sharing is an optional layer over the app that works on the phone
alone; `VITE_LOCAL_ONLY` marks the static build.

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
- **GitHub Pages stays**, as the public static version (below).
- Test on an iPhone from the home screen: first login, expired login, update, offline.

## Phase 2a: one live list

- One Durable Object per household holds the plan, extras and ticks, and pushes changes
  to connected phones. One household for now, but its data is stored under a household id.
- **Meals and extras get stable ids.** Today they are addressed by date and position,
  which breaks when two people edit at once or offline changes are replayed.
- **Phones send small changes that are safe to repeat**: "add meal <id>", "set ticked",
  never "toggle" and never the whole plan. The server applies them with `src/lib`.
- **Offline**: changes wait on the phone and are sent when it is back online.
- **The day range stays per phone; the ticks are shared.** So a tick is no longer deleted
  because its line is outside one phone's range, as `pruneChecked` does now. Each phone
  works out whether a tick covers the amount it is showing. A tick is dropped for good
  only when nothing from today on needs it.
- If the plan needs more than was ticked, the whole line comes back with its full amount,
  as now.
- In the household version the link stops being the plan. It becomes a way to export or
  import a copy, and importing asks first, because it replaces the household's plan. The
  static version keeps its links as they are.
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

## Phases 3 to 6

- **3. Agent access.** Four tools: read the plan, search recipes, add a meal, add to the
  list. Sign-in with the same emails, through
  [Access](https://developers.cloudflare.com/cloudflare-one/access-controls/ai-controls/secure-mcp-servers/).
  Check early that the Claude app can connect; Cloudflare's page doesn't say.
- **4. Suggestions.** Compare the days since the last purchase with the usual gap. Based
  on extras, since recipe ingredients follow the plan, not a habit. A few at most, only
  after several purchases, and either person can dismiss one.
- **5. Prices and receipts.** An optional rough price per shopping unit in
  `data/ingredients.json` ("about 60 francs"). An agent reads a receipt photo and shows
  its matches for approval before saving; approved matches are remembered. Real prices
  go in the database, with date and shop.
- **6. Spending view.** One screen. Per-item charts can follow.

## Cooking track

- **Simple cooking mode** works with today's plain-text steps: large text, tap or swipe.
- **Richer steps.** A step is plain text or text with details: minutes (a range is
  allowed), hands-on or waiting, equipment, and the step it follows if not the one before.
  Some steps hold two times ("bake 35–40 minutes and rest for 10") and must be split.
  Update the `add-recipe` skill, then convert the recipes with a review of each.
- **Timers** need the richer steps. iPhones may pause a web page when locked, so save the
  end time and show the right state on return; don't promise a sound while locked.
- **Meal scheduler**, last: several recipes worked backward from the time to eat.
  Hands-on steps can't overlap, two oven temperatures give a warning, and a late step
  moves the rest.

## Left out

Pantry tracking: it drifts out of sync. "Have it" clears a line and keeps no stock.
