/**
 * The household server, run as Cloudflare runs it but on this machine, with its
 * data in a folder of its own. What edits do is tested in src/lib; this is about
 * storing, sending and sending again.
 */
import { type ChildProcess, spawn } from "node:child_process";
import { globSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { addDays } from "../../src/lib/dates";
import type { Edit } from "../../src/lib/edits";
import type { CookedMeal } from "../../src/lib/history";
import type { ServerMessage } from "../../src/lib/household";
import type { Purchase } from "../../src/lib/purchases";

const PORT = 8799;
const HTTP = `http://localhost:${PORT}`;
const today = new Date().toISOString().slice(0, 10);
const data = mkdtempSync(join(tmpdir(), "menu-lock-server-"));
let server: ChildProcess;

/** With `vars`, over the made-up person and list that `npm run dev:server` has. */
async function start(vars: Record<string, string> = {}): Promise<void> {
	const args = `run dev:server -- --port ${PORT} --persist-to ${data}`.split(" ");
	for (const [name, value] of Object.entries(vars)) args.push("--var", `${name}:${value}`);
	server = spawn("npm", args, { stdio: "ignore", detached: true });
	for (let i = 0; i < 200; i++) {
		const up = await fetch(`${HTTP}/api/me`).catch(() => null);
		if (up?.ok || up?.status === 403) return;
		await new Promise((done) => setTimeout(done, 250));
	}
	throw new Error("the server did not start; try `npm run dev:server`");
}
async function stop(): Promise<void> {
	const group = server?.pid;
	if (!group) return;
	try {
		process.kill(-group, "SIGTERM"); // npm, wrangler and the runtime
		// npm goes first; the runtime holds the data until it is gone too.
		for (let i = 0; i < 200; i++) {
			await new Promise((done) => setTimeout(done, 50));
			process.kill(-group, 0);
		}
	} catch {
		return; // none of them is left
	}
	throw new Error("the server did not stop");
}
beforeAll(() => start());
afterAll(async () => {
	await stop();
	rmSync(data, { recursive: true, force: true });
});

const open = new Set<WebSocket>();
afterEach(() => {
	for (const socket of open) socket.close();
	open.clear();
});

/** A phone: what it sends, and what it is told, in order. */
async function phone(origin = HTTP, query = "") {
	const inbox: unknown[] = [];
	const waiting: ((message: unknown) => void)[] = [];
	// Node's WebSocket takes headers, unlike a browser's.
	const socket = new WebSocket(`${HTTP.replace("http", "ws")}/api/household${query}`, {
		headers: { Origin: origin },
	} as never);
	open.add(socket);
	socket.onmessage = ({ data }) => {
		const message = data === "pong" ? data : JSON.parse(data);
		const next = waiting.shift();
		if (next) next(message);
		else inbox.push(message);
	};
	await new Promise((done, failed) => {
		socket.onopen = done;
		socket.onerror = () => failed(new Error("refused"));
	});
	const next = <T = Extract<ServerMessage, { type: "state" }>>() =>
		new Promise<T>((done) => {
			if (inbox.length > 0) done(inbox.shift() as T);
			else waiting.push(done as (message: unknown) => void);
		});
	const send = (id: string, ...edits: Edit[]) => socket.send(JSON.stringify({ id, today, edits }));
	return { next, send, raw: (text: string) => socket.send(text) };
}
const add = (id: string): Edit => ({
	do: "addExtra",
	id,
	item: { kind: "custom", name: id, quantity: null },
});
const extras = (state: { plan: { extras: { id: string }[] } }) =>
	state.plan.extras.map((e) => e.id);

/** What an AI app is told when it uses a tool. */
async function use(name: string, args: object = {}): Promise<string> {
	const response = await fetch(`${HTTP}/api/mcp`, {
		method: "POST",
		headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: { name, arguments: args },
		}),
	});
	const { result } = (await response.json()) as { result: { content: [{ text: string }] } };
	return result.content[0].text;
}

const carbonara = (day: string) => ({ meals: [{ recipe: "carbonara", day, servings: 2 }] });

it("starts empty, takes the first phone's plan, and tells every phone", async () => {
	const [a, b] = await Promise.all([phone(), phone()]);
	expect(await a.next()).toEqual({
		type: "state",
		rev: 0,
		plan: { dates: {}, extras: [] },
		ticks: {},
		purchases: [],
		you: "ada",
		people: { ada: "Ada" },
	});
	expect((await b.next()).rev).toBe(0);

	// An AI app can't change it yet, so the first phone's plan still counts.
	expect(await use("add_meals", carbonara("today"))).toContain("no plan yet");
	const edits: Edit[] = [add("matches"), { do: "tick", key: "custom:matches", quantities: {} }];
	a.raw(JSON.stringify({ id: "batch-1", today, edits, first: true }));
	const [toA, toB] = await Promise.all([a.next(), b.next()]);
	expect(toA).toMatchObject({ rev: 1, done: "batch-1", ticks: { "custom:matches": {} } });
	expect(extras(toA)).toEqual(["matches"]);
	expect(toB).toEqual(toA);
});

it("applies a batch once, even when it is sent again after someone undid it", async () => {
	const a = await phone();
	const { rev } = await a.next();
	a.send("add-candles", add("candles"));
	await a.next();
	a.send("remove-candles", { do: "remove", ids: ["candles"] });
	await a.next();
	a.send("add-candles", add("candles")); // the first answer got lost
	const again = await a.next();
	expect(again).toMatchObject({ rev: rev + 2, done: "add-candles" });
	expect(extras(again)).not.toContain("candles");
});

it("keeps the changes two phones make at the same moment", async () => {
	const phones = await Promise.all([phone(), phone()]);
	await Promise.all(phones.map((p) => p.next()));
	phones[0]?.send("at-once-1", add("left"));
	phones[1]?.send("at-once-2", add("right"));
	for (const p of phones) {
		await p.next();
		expect(extras(await p.next())).toEqual(expect.arrayContaining(["left", "right"]));
	}
});

it("knows the recipes: a tick nothing needs is dropped, one for a planned meal stays", async () => {
	const a = await phone();
	await a.next();
	a.send(
		"plan-stew",
		{ do: "addMeal", id: "stew", date: today, recipe: "beef_stew_wine_olives" },
		{ do: "tick", key: "onion", quantities: { total: 1000 } },
		{ do: "tick", key: "tofu", quantities: { total: 1000 } },
	);
	const { ticks } = await a.next();
	expect(ticks.onion).toEqual({ total: 1000 });
	expect(ticks).not.toHaveProperty("tofu");
});

it("takes a phone's old plan only while the household has nothing", async () => {
	const a = await phone();
	const { rev } = await a.next();
	expect(rev).toBeGreaterThan(0);
	a.raw(JSON.stringify({ id: "old-plan", today, edits: [add("from-before")], first: true }));
	const answer = await a.next();
	expect(answer).toMatchObject({ rev, done: "old-plan" });
	expect(extras(answer)).not.toContain("from-before");
});

const history = async (): Promise<Purchase[]> => (await fetch(`${HTTP}/api/purchases`)).json();
const buy = (id: string, date = today): Edit => ({
	do: "buy",
	purchase: { id, date, key: "milk", name: "Milk", unit: "ml", quantities: { total: 1000 } },
});

it("keeps every purchase with its date, and an undone one is gone", async () => {
	const a = await phone();
	await a.next();
	a.send("buy-old", buy("last-week", "2026-01-02")); // sent late, from a phone without a connection
	expect((await a.next()).purchases).toEqual([]); // phones get today's only
	a.send("buy-now", buy("now"), buy("mistake"), buy("tomorrow", "2999-01-01"));
	expect((await a.next()).purchases?.map((p) => p.id)).toEqual(["now", "mistake", "tomorrow"]);
	a.send("buy-now", buy("now")); // the answer got lost
	await a.next();
	a.send("unbuy", { do: "unbuy", ids: ["mistake"] });
	expect((await a.next()).purchases?.map((p) => p.id)).toEqual(["now", "tomorrow"]);
	expect((await history()).map(({ id, date }) => [id, date])).toEqual([
		["last-week", "2026-01-02"],
		["now", today],
		["tomorrow", today], // that phone's clock was wrong
	]);
});

const cooked = async (): Promise<CookedMeal[]> => (await fetch(`${HTTP}/api/history`)).json();

it("keeps every meal once its day has passed, also when the plan has dropped it", async () => {
	const a = await phone();
	await a.next();
	const meal = (id: string, days: number): Edit => ({
		do: "addMeal",
		id,
		date: addDays(today, days),
		recipe: "beef_stew_wine_olives",
		servings: 3,
	});
	a.send("meals", meal("long-ago", -20), meal("yesterday", -1), meal("tomorrow", 1));
	const { plan } = await a.next();
	expect(Object.keys(plan.dates)).not.toContain(addDays(today, -20));
	const all = await cooked();
	expect(all.map(({ id, date }) => [id, date])).toEqual([
		["long-ago", addDays(today, -20)],
		["yesterday", addDays(today, -1)],
	]);
	expect(all[0]).toMatchObject({ recipe: "beef_stew_wine_olives", servings: 3 });
	expect(all[0]?.title).toMatch(/stew/i);
});

it("refuses what it can't read, says which, and carries on", async () => {
	const a = await phone();
	const { rev } = await a.next();
	a.raw("not json");
	expect(await a.next<ServerMessage>()).toEqual({ type: "refused", id: "" });
	a.raw(JSON.stringify({ id: "odd", today, edits: [add("ok"), { do: "explode" }] }));
	expect(await a.next<ServerMessage>()).toEqual({ type: "refused", id: "odd" });
	a.raw("ping");
	expect(await a.next<string>()).toBe("pong");
	expect(await (await fetch(`${HTTP}/api/household`)).json()).toMatchObject({ rev });
});

it("shows an AI app the same plan as the phones, and what was cooked before", async () => {
	const a = await phone();
	await a.next();
	const date = addDays(today, 3); // whatever day it is in Zurich
	a.send("for-claude", { do: "addMeal", id: "seen", date, recipe: "carbonara", servings: 2 });
	await a.next();
	const week = await use("get_week");
	expect(week).toMatch(/Spaghetti Carbonara, serves 2 · 6 of 6 to buy: .* · id seen/);
	expect(week).not.toContain("id yesterday");
	expect(await use("search_recipes", { words: "stew" })).toMatch(/last cooked \w{3} \d/);
	expect(await use("get_recipe", { recipe: "carbonara", servings: 2 })).toContain(
		"Spaghetti 160 g",
	);
});

it("tells every phone what an AI app changes, and a repeated call changes nothing", async () => {
	const phones = await Promise.all([phone(), phone()]);
	const [before] = await Promise.all(phones.map((p) => p.next()));
	const told = async () => {
		const [a, b] = await Promise.all(phones.map((p) => p.next()));
		expect(b).toEqual(a);
		return a;
	};
	const date = addDays(today, 5);
	// Two at the same moment, as when an answer is slow and the call is made again.
	const said = await Promise.all([1, 2].map(() => use("add_meals", carbonara(date))));
	expect(said.filter((text) => text.startsWith("Added"))).toHaveLength(1);
	expect(said.filter((text) => text.startsWith("Not added"))).toHaveLength(1);
	const added = await told();
	expect(added?.rev).toBe((before?.rev ?? 0) + 1);
	expect(added?.plan.dates[date]).toMatchObject([{ recipe: "carbonara", servings: 2 }]);

	const meal = added?.plan.dates[date]?.[0]?.id ?? "";
	const later = addDays(today, 6);
	await use("update_meal", { meal, day: later, servings: 3 });
	const moved = await told();
	expect(moved?.plan.dates[later]).toEqual([{ id: meal, recipe: "carbonara", servings: 3 }]);
	expect(moved?.plan.dates).not.toHaveProperty(date);

	const changes = [
		{ do: "swap", ingredient: "guanciale", instead: "bacon jerky", quantity: "2 bags" },
	];
	expect(await use("change_meal", { meal, changes })).toContain("Bacon jerky 2 bags instead of");
	expect((await told())?.plan.dates[later]?.[0]).toMatchObject({
		changes: [{ kind: "swapFree", key: "guanciale", name: "Bacon jerky", quantity: "2 bags" }],
	});
	expect(await use("change_meal", { meal, changes })).toContain("Already so");

	expect(await use("remove_meal", { meal })).toContain("Removed");
	expect((await told())?.plan.dates).not.toHaveProperty(later);
	expect(await use("remove_meal", { meal })).toContain("Nothing to remove");
	expect(await (await fetch(`${HTTP}/api/household`)).json()).toMatchObject({
		rev: (before?.rev ?? 0) + 4,
	});
});

it("tells every phone what an AI app puts on the grocery list, once", async () => {
	const a = await phone();
	const before = await a.next();
	const items = [{ name: "sparklers", quantity: "2 packs" }];
	const said = await Promise.all([1, 2].map(() => use("add_groceries", { items })));
	expect(said.sort()).toEqual([
		"Added: Sparklers 2 packs",
		"Already on the list: Sparklers 2 packs",
	]);
	const added = await a.next();
	expect(added.rev).toBe(before.rev + 1);
	expect(added.plan.extras.at(-1)?.item).toEqual({
		kind: "custom",
		name: "Sparklers",
		quantity: "2 packs",
	});
	expect(await use("get_groceries")).toContain("- Sparklers 2 packs");
	expect(await use("remove_grocery", { name: "sparklers" })).toContain("Removed");
	expect(extras(await a.next())).toEqual(extras(before));
});

it("doesn't let another site connect", async () => {
	await expect(phone("https://evil.example")).rejects.toThrow("refused");
});

it("still serves the app, and has everything after a restart", async () => {
	expect(await (await fetch(HTTP)).text()).toContain("<title>");
	const before = await (await fetch(`${HTTP}/api/household`)).json();
	expect(extras(before)).toContain("matches");
	await stop();
	await start();
	expect(await (await fetch(`${HTTP}/api/household`)).json()).toEqual(before);
	expect(await history()).toHaveLength(3);
	expect(await cooked()).toHaveLength(2);
});

it("opens what was stored before phase 2b, when ticked extras stayed on the list", async () => {
	await stop();
	const files = globSync(join(data, "**/*.sqlite")).filter((file) => !file.includes("metadata"));
	let changed = 0;
	for (const file of files) {
		const db = new DatabaseSync(file);
		if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'state'").get()) {
			const extra = (id: string) => ({ id, item: { kind: "custom", name: id, quantity: null } });
			const plan = { dates: {}, extras: [extra("ticked"), extra("to-buy")] };
			const json = JSON.stringify({ plan, ticks: { "custom:ticked": {} } });
			db.prepare("UPDATE state SET shape = 1, json = ?").run(json);
			db.exec("DROP TABLE purchases");
			changed++;
		}
		db.close();
	}
	expect(changed).toBe(1);
	await start();
	const a = await phone();
	const state = await a.next();
	expect(extras(state)).toEqual(["to-buy"]);
	expect(state).toMatchObject({ ticks: {}, purchases: [] });
	a.send("after", add("new"));
	expect(extras(await a.next())).toEqual(["to-buy", "new"]);
});

it("sends its own recipes to a phone that doesn't have them, but not with every change", async () => {
	await stop();
	const files = globSync(join(data, "**/*.sqlite")).filter((file) => !file.includes("metadata"));
	const recipe = (title: string, ingredient: string) =>
		JSON.stringify({
			id: "tacos-k3f9",
			title,
			author: "Ada",
			servings: 2,
			ingredients: [{ ingredient, amount: 100, unit: "g" }],
			steps: ["Fold."],
		});
	for (const file of files) {
		const db = new DatabaseSync(file);
		if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'recipe_versions'").get()) {
			const add = db.prepare("INSERT INTO recipe_versions VALUES (?, ?, ?, 'ada', '', ?, ?)");
			add.run("tacos-k3f9", 1, 10, 0, recipe("Tacos", "onion"));
			add.run("tacos-k3f9", 2, 20, 0, recipe("Better Tacos", "seitan-x1y2"));
			add.run("affogato", 1, 30, 1, null);
			add.run("carbonara", 1, 40, 0, "{ broken");
			const seitan = JSON.stringify({ name: "Seitan", unit: "g", aisle: "Pantry" });
			db.prepare("INSERT INTO ingredients VALUES ('seitan-x1y2', 20, 'ada', ?)").run(seitan);
		}
		db.close();
	}
	await start();

	const a = await phone();
	const { recipes } = await a.next();
	expect(recipes?.recipes).toMatchObject([
		{ id: "affogato", hidden: true, recipe: null },
		{ id: "carbonara", recipe: "{ broken" },
		{ id: "tacos-k3f9", version: 2, recipe: { title: "Better Tacos" } },
	]);
	expect(Object.keys(recipes?.ingredients ?? {})).toEqual(["seitan-x1y2"]);
	const b = await phone(HTTP, `?recipes=${encodeURIComponent(recipes?.rev ?? "")}`);
	expect(await b.next()).not.toHaveProperty("recipes");
	const c = await phone(HTTP, "?recipes=another");
	expect((await c.next()).recipes).toEqual(recipes);

	// The server counts with them: what was bought for one stays bought, and Claude finds it.
	a.send(
		"tacos",
		{ do: "addMeal", id: "tacos", date: addDays(today, 1), recipe: "tacos-k3f9" },
		{ do: "tick", key: "seitan-x1y2", quantities: { total: 100 } },
		{ do: "addMeal", id: "eaten", date: addDays(today, -20), recipe: "tacos-k3f9" },
	);
	const after = await a.next();
	expect(after).not.toHaveProperty("recipes");
	expect(after.ticks).toEqual({ "seitan-x1y2": { total: 100 } });
	expect((await cooked()).find(({ id }) => id === "eaten")).toMatchObject({
		title: "Better Tacos",
	});
	const found = await use("search_recipes");
	expect(found).toContain("Better Tacos");
	expect(found).not.toContain("id affogato");
	expect(found).toContain("id carbonara"); // the shared one, as its own can't be read
});

it("changes a recipe for good with what goes with it on the plan, tells every phone, and goes back", async () => {
	const phones = await Promise.all([phone(), phone()]);
	await Promise.all(phones.map((p) => p.next()));
	const told = async () => {
		const [a, b] = await Promise.all(phones.map((p) => p.next()));
		expect(b).toEqual(a);
		if (!a) throw new Error("nothing arrived");
		return a;
	};
	const date = addDays(today, 2);
	phones[0]?.send(
		"stew-for-guests",
		{ do: "addMeal", id: "guests", date, recipe: "beef_stew_wine_olives", servings: 4 },
		{
			do: "changeMeal",
			id: "guests",
			change: { kind: "set", key: "onion", amount: 200, unit: "g" },
		},
	);
	const before = await told();
	expect(before).not.toHaveProperty("recipes");
	const read = async () => {
		const text = await use("get_recipe", { recipe: "beef_stew_wine_olives", to_change: true });
		return JSON.parse(text.slice(text.lastIndexOf("\n") + 1));
	};
	const original = await read();
	const recipe = { ...original, servings: original.servings * 2, title: "Our Stew" };

	// The same call twice at once saves one version.
	const said = await Promise.all([1, 2].map(() => use("change_recipe", { version: 0, recipe })));
	expect(said.filter((text) => text.startsWith("Saved"))).toHaveLength(1);
	expect(said.filter((text) => text.startsWith("Already so"))).toHaveLength(1);
	const after = await told();
	expect(after.rev).toBe(before.rev + 1);
	// Phones get it with the names of fields that older apps know.
	const { prep_time: prepTime, cook_time: cookTime, ...rest } = recipe;
	const sent = { ...rest, prepTime, cookTime };
	expect(after.recipes?.recipes).toContainEqual(
		expect.objectContaining({ id: "beef_stew_wine_olives", version: 1, recipe: sent, by: "Ada" }),
	);
	expect(after.plan.dates[date]).toMatchObject([
		{ id: "guests", changes: [{ amount: 400, servings: recipe.servings }] },
	]);

	// From a version that is no longer the newest: refused, and nothing is sent.
	const late = await use("change_recipe", { version: 0, recipe: { ...recipe, title: "Late" } });
	expect(late).toContain("Nothing was changed");
	expect(late).toMatch(/version 1 · .* · Ada · title .* → Our Stew/);

	expect(await use("restore_recipe", { recipe: "beef_stew_wine_olives", version: 0 })).toContain(
		"Back to the original",
	);
	const back = await told();
	expect(back.plan.dates[date]).toMatchObject([
		{ id: "guests", changes: [{ amount: 200, servings: original.servings }] },
	]);
	expect(back.recipes?.rev).not.toBe(after.recipes?.rev);
	expect(await read()).toEqual(original);
	await stop();
	await start();
	// The app gets who and what, not the old recipes.
	const { changes } = await (
		await fetch(`${HTTP}/api/recipe-changes?id=beef_stew_wine_olives`)
	).json();
	expect(changes).toMatchObject([
		{ version: 1, by: "Ada", what: expect.stringContaining("Our Stew") },
		{ version: 2, by: "Ada", what: expect.stringContaining("Back to the original") },
	]);
	expect(Object.keys(changes[0]).sort()).toEqual(["by", "date", "version", "what"]);
	expect(await (await fetch(`${HTTP}/api/recipe-changes`)).json()).toEqual({ changes: [] });
	const history = await use("recipe_history", { recipe: "beef_stew_wine_olives" });
	expect(history).toMatch(/is at version 2:\n- version 2 .*\n- version 1 .*\n- version 0/);
});

it("adds a recipe with a new ingredient once, and has both after a restart", async () => {
	const a = await phone();
	await a.next();
	const recipe = {
		title: "Cowboy Cookies",
		author: "Ada",
		servings: 24,
		ingredients: [{ ingredient: "brown_sugar", amount: 200, unit: "g" }],
		steps: ["Bake."],
	};
	const sugar = { key: "brown_sugar", name: "Brown sugar", unit: "g", aisle: "Pantry" };
	const call = () => use("add_recipe", { recipe, new_ingredients: [sugar] });
	const said = await Promise.all([call(), call()]);
	expect(said.filter((text) => text.startsWith("Saved"))).toHaveLength(1);
	expect(said.filter((text) => text.startsWith("Already there"))).toHaveLength(1);
	const { recipes } = await a.next();
	const key = Object.keys(recipes?.ingredients ?? {}).find((one) => one.startsWith("brown"));
	expect(key).toMatch(/^brown_sugar-[a-z0-9]{4}$/);
	expect(recipes?.recipes).toContainEqual(
		expect.objectContaining({
			id: expect.stringMatching(/^cowboy_cookies-[a-z0-9]{4}$/),
			recipe: expect.objectContaining({
				ingredients: [{ ingredient: key, amount: 200, unit: "g" }],
			}),
		}),
	);
	await stop();
	await start();
	expect(await use("get_recipe", { recipe: "Cowboy Cookies" })).toContain("Brown sugar 200 g");
	expect(await use("hide_recipe", { recipe: "Cowboy Cookies" })).toContain("Hidden");
	expect(await use("search_recipes")).not.toContain("Cowboy");
});

/** Changes the stored data while the server is stopped, and starts it again. */
async function meddle<T>(work: (db: DatabaseSync) => T): Promise<T> {
	await stop();
	const found: T[] = [];
	for (const file of globSync(join(data, "**/*.sqlite"))) {
		if (file.includes("metadata")) continue;
		const db = new DatabaseSync(file);
		if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'state'").get()) found.push(work(db));
		db.close();
	}
	expect(found).toHaveLength(1);
	await start();
	return found[0] as T;
}
type Row = { shape: number; rev: number; json: string };
const stateOf = (db: DatabaseSync) => db.prepare("SELECT shape, rev, json FROM state").get() as Row;

it("leaves out only what can't be read, and sets the original aside with the next change", async () => {
	const before = await (await fetch(`${HTTP}/api/household`)).json();
	const cookedBefore = await cooked();
	const boughtBefore = await history();
	const date = addDays(today, 4);
	const damaged = await meddle((db) => {
		const state = JSON.parse(stateOf(db).json);
		state.plan.dates[date] = [
			{ id: "fine", recipe: "carbonara", servings: 2 },
			{ id: "odd", recipe: "tiramisu", servings: "many" },
			{ id: 5, recipe: "lasagna" },
		];
		state.plan.extras.push({ id: "hologram", item: { kind: "hologram", name: "Lamp" } });
		state.ticks.milk = "yes";
		const json = JSON.stringify(state);
		db.prepare("UPDATE state SET json = ?").run(json);
		db.exec("INSERT INTO meals VALUES ('bad', '2026-01-01', '{ broken')");
		db.exec("INSERT INTO purchases VALUES ('bad', '2026-01-01', '{}')");
		return json;
	});

	const a = await phone();
	const state = await a.next();
	expect(state.rev).toBe(before.rev);
	expect(state.plan.dates[date]).toEqual([
		{ id: "fine", recipe: "carbonara", servings: 2 },
		{ id: "odd", recipe: "tiramisu" },
	]);
	expect(extras(state)).toEqual(extras(before));
	expect(state.ticks).toEqual(before.ticks);
	expect(await history()).toEqual(boughtBefore);
	expect(await cooked()).toEqual(cookedBefore);
	const told =
		/left out: the servings of Tiramisù on .*; Lasagna on .*; Lamp on the grocery list; that .* was ticked off\./;
	expect(await use("get_week")).toMatch(told);

	a.send("carry-on", add("after-damage"));
	expect((await a.next()).rev).toBe(before.rev + 1);
	expect(await use("get_groceries")).toMatch(told);
	a.send("carry-on-2", { do: "remove", ids: ["after-damage", "fine", "odd"] });
	await a.next();

	const aside = await meddle((db) => {
		const rows = db.prepare("SELECT rev, json FROM set_aside").all();
		// Three weeks later nobody needs to hear of it; after three months it goes.
		db.prepare("UPDATE set_aside SET at = ?").run(Date.now() - 21 * 86_400_000);
		return rows;
	});
	expect(aside).toEqual([{ rev: before.rev, json: damaged }]); // once, as it was
	expect(await use("get_week")).not.toContain("left out");
	const late = await meddle((db) => {
		db.prepare("UPDATE set_aside SET at = ?").run(Date.now() - 91 * 86_400_000);
		const plan = db.prepare("EXPLAIN QUERY PLAN DELETE FROM batches WHERE at < 1").all();
		return JSON.stringify(plan);
	});
	expect(late).toContain("batches_at");
	const b = await phone();
	await b.next();
	b.send("much-later", { do: "remove", ids: ["nothing"] });
	await b.next();
	expect(await meddle((db) => db.prepare("SELECT 1 FROM set_aside").all())).toEqual([]);
}, 120_000);

it("leaves alone what is from a newer version or can't be read at all, and carries on after", async () => {
	const good = await meddle(stateOf);
	const before = await (await fetch(`${HTTP}/api/household`)).json();
	for (const bad of [
		{ ...good, shape: 3 },
		{ ...good, json: "{ broken" },
		{ ...good, json: '{"plan":{"dates":{},"extras":[{"id":"x"}]},"ticks":{}}' },
	]) {
		const put =
			({ shape, json }: Row) =>
			(db: DatabaseSync) =>
				db.prepare("UPDATE state SET shape = ?, json = ?").run(shape, json);
		await meddle(put(bad));
		// Any phone, also one with an older app, takes this for no connection and keeps all it has.
		await expect(phone()).rejects.toThrow("refused");
		for (const path of ["household", "history"])
			expect((await fetch(`${HTTP}/api/${path}`)).status).toBe(503);
		expect(await (await fetch(`${HTTP}/api/me`)).json()).toEqual({
			id: "ada",
			name: "Ada",
			stopped: expect.stringContaining("can't be read"),
		});
		for (const said of [
			await use("get_week"),
			await use("add_meals", carbonara("today")),
			await use("hide_recipe", { recipe: "carbonara" }),
		])
			expect(said).toContain("Nothing was read or changed");
		expect(await meddle(stateOf)).toEqual(bad);
		await meddle(put(good));
		expect(await (await fetch(`${HTTP}/api/household`)).json()).toEqual(before);
		const a = await phone();
		expect((await a.next()).rev).toBe(before.rev);
	}
}, 240_000);

it("gives nothing to someone who isn't on the list, or when the list is missing or wrong", async () => {
	const stored = await (await fetch(`${HTTP}/api/household`)).json();
	const ada = { id: "ada", name: "Ada", emails: ["ada@example.com"], household: "home" };
	const list = (...people: unknown[]) => JSON.stringify({ people });
	const eve = { NO_LOGIN: "eve@example.com" };
	for (const [vars, why] of [
		[eve, "not on this household's list"],
		[{ PEOPLE: "" }, "is missing"],
		[{ PEOPLE: list({ ...ada, household: "hmoe" }) }, "a mistake in entry 1"],
		[{ PEOPLE: `${list(ada)},` }, "can't be read"],
	] as const) {
		await stop();
		await start(vars);
		for (const path of ["household", "purchases", "history", "me"]) {
			const response = await fetch(`${HTTP}/api/${path}`);
			expect(response.status).toBe(403);
			expect(await response.json()).toEqual({ refused: expect.stringContaining(why) });
		}
		await expect(phone()).rejects.toThrow("refused");
		expect(await use("get_week")).toContain(why);
		expect(await use("add_meals", carbonara("today"))).toContain(why);
	}
	// A mistake about someone else shuts out nobody, and all is as it was.
	await stop();
	await start({ PEOPLE: list("nonsense", ada) });
	expect(await (await fetch(`${HTTP}/api/me`)).json()).toEqual({ id: "ada", name: "Ada" });
	expect(await (await fetch(`${HTTP}/api/household`)).json()).toEqual(stored);
}, 120_000);

it("keeps each person's hearts, and takes only their own", async () => {
	const one = (id: string, name: string) => ({
		id,
		name,
		emails: [`${id}@example.com`],
		household: "home",
	});
	const PEOPLE = JSON.stringify({ people: [one("ada", "Ada"), one("bob", "Bob")] });
	const heart = (person: string, on = true): Edit => ({
		do: "heart",
		recipe: "carbonara",
		person,
		on,
	});
	await stop();
	await start({ PEOPLE });
	const a = await phone();
	expect(await a.next()).toMatchObject({ you: "ada", people: { ada: "Ada", bob: "Bob" } });
	a.send("heart-1", heart("ada"), heart("bob"));
	expect(await a.next()).toMatchObject({ done: "heart-1", hearts: { carbonara: ["ada"] } });

	await stop();
	await start({ PEOPLE, NO_LOGIN: "bob@example.com" });
	const b = await phone();
	expect(await b.next()).toMatchObject({ you: "bob", hearts: { carbonara: ["ada"] } });
	b.send("heart-2", heart("bob"), heart("ada", false));
	expect((await b.next()).hearts).toEqual({ carbonara: ["ada", "bob"] });
	b.send("heart-3", heart("bob", false));
	expect((await b.next()).hearts).toEqual({ carbonara: ["ada"] });

	await stop();
	await start(); // without Bob, as before
}, 60_000);

it("keeps what is being cooked, sends it to every phone, and forgets it when it is finished", async () => {
	const [a, b] = await Promise.all([phone(), phone()]);
	await Promise.all([a.next(), b.next()]);
	const cooking = { id: "c1", date: today, recipe: "lasagna", servings: 4, step: 0, timers: [] };
	const ragu = { name: "Ragù", ends: Date.now() + 60_000 };
	a.send("cook-1", { do: "cook", cooking });
	expect((await b.next()).cooking).toEqual(cooking);
	b.send(
		"cook-2",
		{ do: "goToStep", id: "c1", step: 5 }, // as an older app does
		{ do: "markStep", id: "c1", step: 6, done: true },
		{ do: "setTimer", id: "c1", timer: ragu },
	);
	await a.next();
	expect((await a.next()).cooking).toEqual({ ...cooking, step: 5, ahead: [6], timers: [ragu] });
	await stop();
	await start();
	const c = await phone();
	expect((await c.next()).cooking).toEqual({ ...cooking, step: 5, ahead: [6], timers: [ragu] });
	c.send("cook-3", { do: "finishCooking", id: "c1" });
	expect((await c.next()).cooking).toBeUndefined();
});

it("lets an AI app cook on every screen, and see what is tapped there", async () => {
	const a = await phone();
	await a.next();
	expect(await use("start_cooking", { recipe: "lasagna" })).toContain("Started.");
	const { cooking } = await a.next();
	expect(cooking).toMatchObject({ recipe: "lasagna", step: 0 });
	a.send("tap", { do: "goToStep", id: cooking?.id ?? "", step: 5 });
	await a.next();
	expect(await use("get_cooking")).toContain("Step 5 of 12");
	expect(await use("mark_step", { step: 6 })).toContain("Step 7 of 12");
	expect((await a.next()).cooking).toMatchObject({ step: 5, ahead: [6] });
	expect(await use("set_timer", { name: "Ragù" })).toContain("Started: Ragù");
	expect((await a.next()).cooking?.timers).toMatchObject([{ name: "Ragù" }]);
	expect(await use("finish_cooking")).toContain("Finished");
	expect((await a.next()).cooking).toBeUndefined();
});

it("deletes several recipes together, or none of them", async () => {
	const a = await phone();
	await a.next();
	const change = (...recipes: string[]) =>
		fetch(`${HTTP}/api/recipe`, {
			method: "POST",
			headers: { "Content-Type": "application/json", Origin: HTTP },
			body: JSON.stringify(recipes.map((recipe) => ({ do: "hide", recipe }))),
		});
	expect((await change("lasagna", "no_such_recipe")).status).toBe(409);
	expect(await use("search_recipes")).toContain("lasagna");
	expect((await change("lasagna", "affogato")).status).toBe(200);
	// Both in one message.
	const { recipes } = await a.next();
	for (const id of ["lasagna", "affogato"])
		expect(recipes?.recipes).toContainEqual(expect.objectContaining({ id, hidden: true }));
	expect(await use("search_recipes")).not.toContain("lasagna");
});

const erase = async (what: string, origin = HTTP) =>
	(
		await fetch(`${HTTP}/api/erase`, {
			method: "POST",
			headers: { "Content-Type": "application/json", Origin: origin },
			body: JSON.stringify({ erase: what }),
		})
	).status;
const rowsOf = (table: string): number => {
	const files = globSync(join(data, "**/*.sqlite")).filter((file) => !file.includes("metadata"));
	for (const file of files) {
		const db = new DatabaseSync(file, { readOnly: true });
		const has = db.prepare("SELECT 1 FROM sqlite_master WHERE name = ?").get(table);
		const row = has && db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get();
		db.close();
		if (row) return Number(row.n);
	}
	throw new Error(`no table ${table}`);
};

it("starts over for everyone, but keeps what was cooked and bought", async () => {
	const [a, b] = await Promise.all([phone(), phone()]);
	await Promise.all([a.next(), b.next()]);
	const day = (id: string, days: number): Edit => ({
		do: "addMeal",
		id,
		date: addDays(today, days),
		recipe: "tacos-k3f9",
	});
	const dish = { id: "dish", date: today, recipe: "tacos-k3f9", servings: 2, step: 0, timers: [] };
	a.send("full", day("just-eaten", -3), day("next", 2), buy("milk"), { do: "cook", cooking: dish });
	const [{ rev, cooking }] = await Promise.all([a.next(), b.next()]);
	expect(cooking).toBeDefined();
	const [cookedBefore, boughtBefore] = [await cooked(), await history()];
	expect(cookedBefore.map(({ id }) => id)).toContain("just-eaten");

	expect(await erase("everything", "https://evil.example")).toBe(403);
	expect(await erase("everything")).toBe(200);
	const [toA, toB] = await Promise.all([a.next(), b.next()]);
	expect(toB).toEqual(toA);
	expect(toA).toEqual({
		type: "state",
		rev: rev + 1, // and not 0, or the next phone would bring its own plan back
		plan: { dates: {}, extras: [] },
		ticks: {},
		purchases: [],
		cooked: expect.objectContaining({ "tacos-k3f9": addDays(today, -3) }),
		recipes: { rev: "", recipes: [], ingredients: {} },
		reset: expect.any(String),
	});
	// The meal of three days ago was only in the plan, and its recipe is gone.
	expect(await cooked()).toEqual(cookedBefore);
	expect((await cooked()).find(({ id }) => id === "just-eaten")?.title).toBe("Better Tacos");
	expect(await history()).toEqual(boughtBefore);
	for (const table of ["recipe_versions", "ingredients", "cooking", "hearts", "set_aside"])
		expect(rowsOf(table)).toBe(0);
	expect(await use("search_recipes")).not.toContain("Tacos");
	expect(await use("get_history")).toContain("- Better Tacos, serves 2 · recipe tacos-k3f9");
});

it("ignores what a phone changed before a reset it hadn't heard of, but not what an older app did", async () => {
	const a = await phone();
	const { rev, reset } = await a.next();
	const send = (id: string, more: object) =>
		a.raw(JSON.stringify({ id, today, edits: [add(id)], ...more }));
	for (const [id, knew] of [
		["before-any", ""],
		["before-last", "an-earlier-one"],
	]) {
		send(id as string, { reset: knew });
		const told = await a.next();
		expect(told).toMatchObject({ rev, reset }); // which makes the phone drop it
		expect(told).not.toHaveProperty("done");
	}
	send("after-it", { reset });
	expect(extras(await a.next())).toEqual(["after-it"]);
	send("older-app", {});
	expect(extras(await a.next())).toEqual(["after-it", "older-app"]);
	a.raw(JSON.stringify({ id: "own-plan", today, edits: [add("mine")], first: true }));
	expect(extras(await a.next())).toEqual(["after-it", "older-app"]);
});

it("deletes the history alone, with the past days the plan still has", async () => {
	const a = await phone();
	await a.next();
	const day = (id: string, days: number): Edit => ({
		do: "addMeal",
		id,
		date: addDays(today, days),
		recipe: "carbonara",
	});
	a.send("around", day("past", -3), day("ahead", 3), buy("eggs"));
	const before = await a.next();
	expect((await cooked()).map(({ id }) => id)).toContain("past");
	expect(await erase("history")).toBe(200);
	const after = await a.next();
	expect(await cooked()).toEqual([]);
	expect(await history()).toEqual([]);
	expect(before.cooked).toBeDefined();
	expect(after).not.toHaveProperty("cooked");
	expect(Object.keys(after.plan.dates)).toEqual([addDays(today, 3)]);
	expect(after).toMatchObject({ reset: before.reset, purchases: before.purchases });
	expect(extras(after)).toEqual(extras(before));
	a.send("later", buy("bread"));
	await a.next();
	expect((await history()).map(({ id }) => id)).toEqual(["bread"]);

	// After a restart nothing comes back, and phones still hear of the reset.
	await stop();
	await start();
	expect(await cooked()).toEqual([]);
	expect(await (await phone()).next()).toMatchObject({ reset: before.reset });
});
