/**
 * Screenshots of every screen, for looking at after a visual change:
 * phone (390×844) and desktop (1280×800), light and dark, into shots/.
 *
 *   npm run shots            builds, then runs this
 *   tsx scripts/shots.ts     reuses the existing dist/
 *   tsx scripts/shots.ts recipe cook   only the screens whose names start with one of these
 */
import { mkdir, rm } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { formatNotListed, STOPPED } from "../src/lib/format";

/** `days` from today, as YYYY-MM-DD. */
function iso(days: number): string {
	const d = new Date();
	d.setDate(d.getDate() + days);
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A plan already on the phone (src/lib/stored.ts), so the plan and the grocery list have something on them. */
const PLAN = JSON.stringify({
	version: 1,
	plan: {
		dates: {
			[iso(0)]: ["carbonara", "fennel_orange_salad"],
			[iso(1)]: [{ recipe: "beef_stew_wine_olives", servings: 6 }],
			[iso(2)]: [{ item: { name: "Leftover pizza", quantity: null } }],
			[iso(3)]: ["lemon_chicken_scaloppine", "roast_potatoes_rosemary"],
			[iso(4)]: ["pasta_alla_norma", "tiramisu"],
			[iso(6)]: [{ recipe: "lasagna", servings: 8 }],
			[iso(8)]: ["saffron_risotto"],
		},
		extras: [
			{ name: "milk", amount: 1, unit: "l" },
			{ name: "egg", amount: 6 },
			{ name: "toilet_paper", amount: 1, unit: "pack" },
			{ name: "dish_soap" },
			{ name: "Candles", quantity: "1 box" },
		],
	},
	// Half shopped: today's salad is all bought, and some of the rest.
	grocery: {
		ticks: Object.fromEntries(
			"fennel orange olives red_onion olive_oil salt black_pepper spaghetti egg garlic onion carrot"
				.split(" ")
				.map((key) => [key, { total: 1000 }]),
		),
	},
	hearts: {
		carbonara: ["ada", "zoe"],
		affogato: ["zoe"],
		beef_stew_wine_olives: ["ada", "zoe"],
		hummus: ["ada"],
	},
	cooked: { affogato: "2026-01-06", carbonara: "2026-02-11", hummus: "2025-11-30" },
	household: "Mill Street",
	you: "ada",
	people: { ada: "Ada", zoe: "Zoe" },
});

/** What the server sends the first phone of a household. */
const NEW_HOUSEHOLD = JSON.stringify({
	type: "state",
	rev: 0,
	plan: { dates: {}, extras: [] },
	ticks: {},
	household: { id: "mill", name: "Mill Street" },
	you: "eve",
	people: { eve: "Eve" },
});

/** The lasagna is being cooked, from this step on; at the ragù, the béchamel is further. */
const cooking = (step: number) =>
	JSON.stringify({
		...JSON.parse(PLAN),
		cooking: {
			id: "cooking",
			date: iso(0),
			recipe: "lasagna",
			servings: 6,
			step,
			...(step === 5 ? { ahead: [6] } : {}),
			timers:
				step === 5
					? [
							{ name: "Ragù", ends: Date.now() + 67 * 60_000 },
							{ name: "Roux", ends: Date.now() - 5_000 },
						]
					: [],
		},
	});

/** The household's own recipes on the phone (src/lib/own.ts), and what the server says was changed. */
const OWN = JSON.stringify({
	rev: "1",
	recipes: [
		{
			id: "carbonara",
			version: 2,
			hidden: false,
			by: "Ada",
			date: "2026-01-12",
			recipe: {
				id: "carbonara",
				title: "Spaghetti Carbonara",
				author: "Lorenzo",
				servings: 4,
				description: "Egg yolks, two cheeses, crisp guanciale and plenty of black pepper.",
				cuisine: "Italian",
				tags: ["pasta", "quick", "classic"],
				prepTime: 10,
				cookTime: 15,
				ingredients: [
					{ ingredient: "spaghetti", amount: 320, unit: "g" },
					{ ingredient: "guanciale", amount: 200, unit: "g", note: "cut into strips" },
					{ ingredient: "egg", amount: 5, note: "4 yolks and 1 whole" },
					{ ingredient: "pecorino", amount: 40, unit: "g", note: "grated" },
				],
				steps: [
					{
						text: "Boil the spaghetti in lightly salted water.",
						uses: [{ ingredient: "spaghetti" }],
						tools: ["pot"],
						time: { minutes: 9, max_minutes: 10, hands_off: true, timer: "Spaghetti" },
						until: "al dente",
					},
					"Toss everything together.",
				],
			},
		},
		{ id: "lasagna", version: 1, hidden: true, by: "Ada", date: "2026-01-12", recipe: null },
		{ id: "affogato", version: 1, hidden: true, by: "Zoe", date: "2026-01-04", recipe: null },
	],
	ingredients: {},
});
const CHANGES = [
	{ version: 1, date: "2026-01-04", by: "Zoe", what: "Guanciale 150 g → 200 g" },
	{
		version: 2,
		date: "2026-01-12",
		by: "Ada",
		what: "description changed; Pecorino Romano 80 g → 40 g; step 1 changed",
	},
];

/** The carbonara as someone was editing it, from the version before: the amount and a step can't be right. */
const DRAFT = JSON.stringify({
	version: 2,
	base: { ...JSON.parse(OWN).recipes[0].recipe, prepTime: undefined, cookTime: undefined },
	form: {
		title: "Our Carbonara",
		description: "",
		servings: "4",
		prepTime: "",
		cookTime: "15",
		cuisine: "Italian",
		author: "Lorenzo",
		tags: ["pasta"],
		lines: [
			{ key: "spaghetti", amount: "a lot", unit: "g", note: "", optional: false },
			{ key: "egg", amount: "5", unit: "pcs", note: "4 yolks and 1 whole", optional: false },
		],
		steps: [
			{ text: "", minutes: "9", most: "", handsOff: false, uses: [], kept: {} },
			{ text: "Toss.", minutes: "", most: "", handsOff: false, uses: [], kept: {} },
		],
	},
});

/** Add a line here for every new screen. `own`: with a recipe the household changed. `plan`: with the fixture plan. `cooking`: with it, and cooking at that step. `open`: the button that opens its sheet. `type`: what is typed in it. `pick`: what is tapped after that. `draft`: with a form that wasn't saved. `full`: what opens is no sheet. `unused`: the server says that this household is new. `moved`: this phone was in another. `dropped`: a reset took what was changed on this phone. `refused`: signed in, but not on the list of people. `stopped`: the server can't read its plan. */
const SCREENS = [
	{ name: "planner", hash: "#/", plan: true },
	{ name: "planner-shopping", hash: "#/", plan: true, open: /to buy for Beef Stew/ },
	{ name: "planner-empty", hash: "#/" },
	{ name: "planner-refused", hash: "#/", refused: true },
	{ name: "planner-stopped", hash: "#/", plan: true, stopped: true },
	{ name: "recipes", hash: "#/recipes", plan: true },
	{ name: "planner-picker", hash: "#/", plan: true, open: /^Add a meal on/ },
	{ name: "recipes-filtered", hash: "#/recipes?diet=veg&time=20" },
	{ name: "recipes-liked", hash: "#/recipes?sort=liked", plan: true },
	{ name: "recipes-longest", hash: "#/recipes?sort=longest&time=20", plan: true },
	{ name: "recipes-filters", hash: "#/recipes?sort=liked", plan: true, open: /^Filters/ },
	{
		name: "recipes-select",
		hash: "#/recipes",
		plan: true,
		own: true,
		open: /^Select$/,
		pick: [/^Beef Stew/, /^Fennel/],
	},
	{ name: "recipe", hash: "#/recipe/carbonara", plan: true },
	{ name: "recipe-own", hash: "#/recipe/carbonara", plan: true, own: true },
	{ name: "recipe-changes", hash: "#/recipe/carbonara", own: true, open: /^Your version/ },
	{ name: "recipe-delete", hash: "#/recipe/carbonara", plan: true, own: true, open: /^Delete$/ },
	{ name: "edit", hash: "#/recipe/carbonara/edit" },
	{ name: "edit-draft", hash: "#/recipe/carbonara/edit", own: true, draft: true },
	{ name: "edit-line", hash: "#/recipe/carbonara/edit", open: /^Guanciale/ },
	{ name: "edit-step", hash: "#/recipe/lasagna/edit", open: /^3/ },
	{
		name: "edit-order",
		hash: "#/recipe/carbonara/edit",
		open: /^Reorder$/,
		full: true,
	},
	{ name: "edit-leave", hash: "#/recipe/carbonara/edit", own: true, draft: true, open: /^Cancel$/ },
	{ name: "new-recipe", hash: "#/recipe/new" },
	{
		name: "new-ingredient",
		hash: "#/recipe/new",
		open: /^\+ Ingredient$/,
		type: "smoked bacon jam",
		pick: [/^New:/, /^grams$/, /^Pantry$/],
	},
	{ name: "household", hash: "#/household", plan: true, own: true },
	{ name: "household-reset", hash: "#/household", plan: true, own: true, open: /^Reset…/ },
	{
		name: "household-history",
		hash: "#/household",
		plan: true,
		own: true,
		open: /^Delete history/,
	},
	{ name: "planner-dropped", hash: "#/", dropped: true },
	{ name: "planner-welcome", hash: "#/", unused: true },
	{ name: "planner-moved", hash: "#/", unused: true, moved: true },
	{ name: "deleted", hash: "#/deleted", own: true },
	{ name: "grocery", hash: "#/grocery", plan: true },
	{ name: "grocery-meals", hash: "#/grocery", plan: true, open: /^resolved from/ },
	{ name: "grocery-empty", hash: "#/grocery" },
	{ name: "cook-nothing", hash: "#/cook" },
	{ name: "cook-get-out", hash: "#/cook", cooking: 0 },
	{ name: "cook-first", hash: "#/cook", cooking: 1 },
	{ name: "cook-steps", hash: "#/cook", cooking: 5 },
	{ name: "cook-later", hash: "#/cook", cooking: 5, open: /^Whisk in the warm milk/ },
	{ name: "cook-meet", hash: "#/cook", cooking: 10 },
	{ name: "cook-elsewhere", hash: "#/", cooking: 5 },
	{ name: "not-found", hash: "#/shopping" },
];

const VIEWPORTS = [
	{ name: "phone", width: 390, height: 844 },
	{ name: "desktop", width: 1280, height: 800 },
] as const;

const SCHEMES = ["light", "dark"] as const;

const OUT = "shots";

/** When the app says it is offline, in milliseconds: `OFFLINE_AFTER` in src/state/sync.ts. */
const OFFLINE_AFTER = 3_000;

const wanted = process.argv.slice(2);
const screens = SCREENS.filter(
	({ name }) => wanted.length === 0 || wanted.some((start) => name.startsWith(start)),
);
const unknown = wanted.filter((start) => !SCREENS.some(({ name }) => name.startsWith(start)));
if (unknown.length > 0) throw new Error(`No screen starts with: ${unknown.join(", ")}`);

const server = await preview({ preview: { port: 4174, strictPort: false } });
const origin = server.resolvedUrls?.local[0];
if (!origin) throw new Error("vite preview did not report a local URL");

if (wanted.length === 0) await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
/** One screen, in one size and one scheme. */
async function shoot(
	screen: (typeof SCREENS)[number],
	viewport: (typeof VIEWPORTS)[number],
	colorScheme: (typeof SCHEMES)[number],
) {
	// A fresh context (and so fresh storage) per screen: one screen's plan must not leak into the next.
	const context = await browser.newContext({
		viewport: { width: viewport.width, height: viewport.height },
		deviceScaleFactor: 2,
		colorScheme,
		reducedMotion: "reduce",
	});
	const page = await context.newPage();
	// There is no server here. The app says so after a while, which a slow page would reach and a quick one not.
	await page.addInitScript((after) => {
		const later = window.setTimeout.bind(window);
		window.setTimeout = ((run: TimerHandler, ms?: number) =>
			ms === after ? 0 : later(run, ms)) as typeof window.setTimeout;
	}, OFFLINE_AFTER);
	if ("plan" in screen)
		await page.addInitScript((plan) => localStorage.setItem("menu-lock.state", plan), PLAN);
	if ("cooking" in screen)
		await page.addInitScript(
			(state) => localStorage.setItem("menu-lock.state", state),
			cooking(screen.cooking),
		);
	if ("own" in screen) {
		await page.addInitScript((own) => localStorage.setItem("menu-lock.recipes", own), OWN);
		await page.route("**/api/recipe-changes*", (route) =>
			route.fulfill({ json: { changes: CHANGES } }),
		);
	}
	if (screen.name.startsWith("household"))
		for (const [what, n] of [
			["history", 64],
			["purchases", 212],
		] as const)
			await page.route(`**/api/${what}?*`, (route) =>
				route.fulfill({ json: Array.from({ length: n }, () => 0) }),
			);
	if ("draft" in screen)
		await page.addInitScript(
			(draft) => localStorage.setItem("menu-lock.draft.carbonara", draft),
			DRAFT,
		);
	if ("dropped" in screen)
		await page.addInitScript(() =>
			localStorage.setItem("menu-lock.state", '{"version":1,"reset":"r","dropped":3}'),
		);
	if ("unused" in screen)
		await page.routeWebSocket("**/api/household?*", (socket) => socket.send(NEW_HOUSEHOLD));
	if ("moved" in screen)
		await page.addInitScript(() => localStorage.setItem("menu-lock.moved", "yes"));
	if ("refused" in screen)
		await page.route("**/api/me", (route) =>
			route.fulfill({
				status: 403,
				json: { refused: formatNotListed("eve@example.com", "unlisted", []) },
			}),
		);
	if ("stopped" in screen)
		await page.route("**/api/me", (route) => route.fulfill({ json: { stopped: STOPPED } }));
	await page.goto(origin + screen.hash);
	await page.evaluate(async () => {
		await document.fonts.ready;
		// Full-page shots: load the images below the fold too.
		for (const img of document.images) img.loading = "eager";
		await Promise.all([...document.images].map((img) => img.decode().catch(() => {})));
	});
	// Things fixed to the viewport would land mid-page in a full-page shot.
	await page.addStyleTag({
		content: 'nav[aria-label="Sections"], [data-fixed] { position: static !important; }',
	});
	const sheet = "open" in screen && screen.open;
	if (sheet) await page.getByRole("button", { name: sheet }).first().click();
	if ("type" in screen) await page.getByRole("dialog").getByRole("textbox").fill(screen.type);
	if ("pick" in screen)
		for (const name of screen.pick) await page.getByRole("button", { name }).click();
	await page.waitForTimeout(sheet ? 800 : 400); // let entrance animations settle
	const path = `${OUT}/${screen.name}.${viewport.name}.${colorScheme}.png`;
	await page.screenshot({ path, fullPage: !sheet || "full" in screen });
	console.log(path);
	await context.close();
}

const jobs = VIEWPORTS.flatMap((viewport) =>
	SCHEMES.flatMap((scheme) => screens.map((screen) => () => shoot(screen, viewport, scheme))),
);
try {
	// A few at a time: each has a context of its own, so none sees another's plan.
	await Promise.all(
		Array.from({ length: Math.min(4, availableParallelism()) }, async () => {
			for (let job = jobs.shift(); job; job = jobs.shift()) await job();
		}),
	);
} finally {
	await browser.close();
	await server.close();
}
