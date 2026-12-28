# menu.lock

Recipes, a meal plan for the coming days, and the grocery list resolved from it.

**One plan for the household.** Everyone in it sees the same plan and grocery list, live,
and changes made without a connection are sent later. It started as a lockfile kept in the
URL; the frozen static version still works that way.

> **Status: being built.** This is the TypeScript rewrite of the proof of concept
> [`cooking-rs`](https://github.com/lorenzocerrone/cooking-rs). The brief is
> [`docs/REWRITE_PLAN.md`](docs/REWRITE_PLAN.md); progress and decisions are in
> [`docs/decisions.md`](docs/decisions.md).

## Develop

Node 22 or newer.

```sh
npm install
npm run dev      # dev server
npm run check    # lint + format, types, unit tests: run before every commit
npm run e2e      # browser tests (first time: npx playwright install chromium)
npm run shots    # screenshots of every screen into shots/
npm run build    # static site into dist/
```

## Data

Recipes are JSON files in `data/recipes/`, one per recipe; `data/ingredients.json` is the
ingredient dictionary they refer to (name, shopping unit, aisle, piece size). Every
recipe ingredient must be in the dictionary and its amount must convert into that
ingredient's shopping unit, so the grocery list is always one number in one unit per
line. `npm run check` validates all of it and says which file and line is wrong.

To add a recipe, open Claude Code in this repo and paste or dictate it, attach a photo of
it, or send a link (the `add-recipe` skill): it maps the ingredients to the dictionary,
shows a preview to confirm, runs the checks and commits.

## Stack

Vite, React, TypeScript (strict), TanStack Router (hash history), Zustand, Tailwind CSS,
Motion, Vaul, dnd-kit, Zod; Biome, Vitest and Playwright for checking.

## Deploy (Cloudflare, private)

The household's app is a Cloudflare Worker behind an email login (`docs/ROADMAP.md`,
phase 1). `wrangler.jsonc` describes the Worker. Cloudflare builds from GitHub itself, so
no deploy secret is kept in this public repo: `main` is the live app and every other
branch gets a preview, linked on its pull request.

One-time setup, in the Cloudflare dashboard:

1. **Workers & Pages → Create → import this repository.** Name `menu-lock` (it must match
   `wrangler.jsonc`), production branch `main`, build command
   `npm run check && npm run build`, deploy command `npm run deploy`, preview command
   `npm run deploy:preview`, with builds for other branches turned on, except `gh-pages`.
2. **Zero Trust → Access → Applications → Add → Self-hosted**, for the hostname
   `menu-lock.<subdomain>.workers.dev` with no path. One Allow policy listing the
   household's emails, login by one-time PIN, session duration one month. Don't use the
   Worker's own Access tab for the live app: it blocks the WebSockets the shared list needs.
3. **The Worker → Access → Protect this Worker → Previews only**, with the same policy.
4. **For Claude**: in the Access application, **Advanced settings → Managed OAuth**, on, with
   `https://claude.ai/api/mcp/auth_callback` as the only allowed redirect URI, localhost and
   loopback clients off, and a grant session of one month (`730h`). Each person then adds
   `https://<the app's address>/api/mcp` as a custom connector in Claude.
5. Check in a private window: the live address, a preview, and an email that isn't
   on the list (it must never receive a code).

The emails are entered in Cloudflare only, never in this repo.

## The old static version

`lorenzocerrone.github.io/menu-lock/` is a frozen copy from 2026-12-27, before the shared
list: it keeps the plan on the device and in the link, and gets no updates. GitHub Pages
serves it from the `gh-pages` branch, so keep that branch. Its last source is commit
`dc6528e`.
