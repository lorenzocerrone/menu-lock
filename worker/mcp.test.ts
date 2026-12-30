import { beforeEach, describe, expect, it, vi } from "vitest";
import { DATA } from "../src/dataset";
import { planCooking } from "../src/lib/cookingTools";
import type { Edit } from "../src/lib/edits";
import { applyEdit, type Shared } from "../src/lib/edits";
import { NO_OWN, type Own, withOwn } from "../src/lib/own";
import { EMPTY_PLAN } from "../src/lib/plan";
import { planChange } from "../src/lib/planning";
import { planVersion, type Version } from "../src/lib/recipeChanges";
import { type HouseholdTools, handleMcp, type Look } from "./mcp";

/** Just after midnight in Zurich, still the 27th in UTC. */
const NOW = Date.UTC(2026, 11, 27, 23, 30);
const NOTHING: Shared = { plan: EMPTY_PLAN, ticks: {}, purchases: [] };
let own: Own = NO_OWN;
/** Of the one recipe a test changes. */
let versions: Version[] = [];
let household: Look = { shared: NOTHING, recorded: [] };
beforeEach(() => {
	own = NO_OWN;
	versions = [];
	household = { shared: NOTHING, recorded: [] };
});
const plan = (...edits: Edit[]) => {
	household = { ...household, shared: edits.reduce(applyEdit, household.shared) };
};

const JSON_TYPE = { "Content-Type": "application/json" };

/** As worker/household.ts does it, without the storage. */
const tools: HouseholdTools = {
	recipes: async () => own,
	look: async () => household,
	versions: async () => versions,
	changeRecipe: async (wish, person, today) => {
		const { data } = withOwn(DATA, own);
		const { plan } = household.shared;
		const now = {
			shared: DATA,
			data,
			versionsOf: () => versions,
			plan,
			today,
			ending: () => "new1",
		};
		const { save, edits: _, ...answer } = planVersion(wish, now);
		if (save) {
			versions = [...versions, { ...save, date: today, by: person }];
			own = {
				rev: `${save.version}`,
				recipes: [save],
				ingredients: { ...own.ingredients, ...save.ingredients },
			};
		}
		return answer;
	},
	change: async (wanted, today) => {
		const { edits, ...answer } = planChange(
			wanted,
			household.shared,
			today,
			withOwn(DATA, own).data,
			() => "new",
		);
		plan(...edits);
		return answer;
	},
	cook: async (wish, today) => {
		const at = { today, now: Date.now(), data: withOwn(DATA, own).data };
		const { edits, ...answer } = planCooking(wish, household.shared, at, () => "new");
		plan(...edits);
		return answer;
	},
};

/** The status and the answer to what an AI app sends. */
async function send(
	body: unknown,
	headers: Record<string, string> = {},
	method = "POST",
	data = DATA,
) {
	const request = new Request("https://menu-lock.example/api/mcp", { method });
	// `Origin` can't be set on a browser-like Request, and is read back here.
	Object.defineProperty(request, "headers", { value: new Headers({ ...JSON_TYPE, ...headers }) });
	const text = typeof body === "string" ? body : JSON.stringify(body);
	Object.defineProperty(request, "json", { value: async () => JSON.parse(text) });
	const response = await handleMcp(
		request,
		{ person: "ada", household: tools, timeZone },
		data,
		NOW,
	);
	const answer = await response.text();
	return { status: response.status, answer: answer.startsWith("{") ? JSON.parse(answer) : answer };
}
/** Where the household asking is. */
let timeZone = "Europe/Zurich";
const ask = (method: string, params?: object) => ({ jsonrpc: "2.0", id: 7, method, params });

async function use(name: string, args?: object): Promise<{ text: string; isError: boolean }> {
	const { answer } = await send(ask("tools/call", { name, arguments: args }));
	return { text: answer.result.content[0].text, isError: answer.result.isError };
}

describe("the MCP address", () => {
	it("introduces itself, in the version asked for when it speaks it", async () => {
		const hello = async (protocolVersion: string) =>
			(await send(ask("initialize", { protocolVersion }))).answer;
		expect(await hello("2025-06-18")).toMatchObject({
			jsonrpc: "2.0",
			id: 7,
			result: { protocolVersion: "2025-06-18", serverInfo: { name: "menu.lock" } },
		});
		expect((await hello("2099-01-01")).result.protocolVersion).toBe("2025-11-25");
		const ready = { jsonrpc: "2.0", method: "notifications/initialized" };
		expect(await send(ready)).toEqual({ status: 202, answer: "" });
	});

	it("says what is missing from the plan, once, and nothing when it can't be read", async () => {
		const missing = ["Tiramisu on Thu 31 Dec", "Tiramisu on Thu 31 Dec"];
		household = { ...household, missing };
		for (const name of ["get_week", "get_groceries"])
			expect((await use(name)).text).toMatch(/left out: Tiramisu on Thu 31 Dec\. Unless/);

		const { look } = tools;
		tools.look = async () => ({ stopped: "Not right now" });
		for (const name of ["get_week", "get_groceries", "search_recipes"])
			expect(await use(name)).toEqual({ text: "Not right now", isError: true });
		tools.look = look;
	});

	it("answers from the recipes it is given", async () => {
		const only = DATA.recipeById.get("tiramisu");
		if (!only) throw new Error("no tiramisu to test with");
		const one = { ...DATA, recipes: [only], recipeById: new Map([[only.id, only]]) };
		const { answer } = await send(ask("tools/list"), {}, "POST", one);
		const search = answer.result.tools.find((t: { name: string }) => t.name === "search_recipes");
		expect(search.inputSchema.properties.tags.items.enum).toEqual([...only.tags].sort());
		const found = await send(ask("tools/call", { name: "search_recipes" }), {}, "POST", one);
		expect(found.answer.result.content[0].text).toContain(`id ${only.id}`);
		const other = DATA.recipes.find((recipe) => recipe !== only);
		expect(found.answer.result.content[0].text).not.toContain(other?.title);
	});

	it("knows the household's own recipes, and works without them", async () => {
		const recipe = {
			title: "Our Tiramisu",
			author: "Ada",
			servings: 3,
			tags: ["ours"],
			ingredients: [{ ingredient: "egg", amount: 3 }],
			steps: ["Mix."],
		};
		own = {
			rev: "1",
			recipes: [
				{ id: "tiramisu", version: 1, hidden: false, recipe: { ...recipe, id: "tiramisu" } },
				{ id: "affogato", version: 1, hidden: true, recipe: null },
			],
			ingredients: {},
		};
		expect((await use("search_recipes", { tags: ["ours"] })).text).toContain("Our Tiramisu");
		expect((await use("search_recipes")).text).not.toContain("id affogato");
		expect((await use("get_recipe", { recipe: "tiramisu" })).text).toContain("serves 3");

		// The household may still run older code for a while after a deploy.
		const { recipes } = tools;
		tools.recipes = () => Promise.reject(new Error("no such method"));
		const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
		expect((await use("get_recipe", { recipe: "tiramisu" })).text).toContain("serves 6");
		quiet.mockRestore();
		tools.recipes = recipes;
	});

	it("changes a recipe for good, for the person who is signed in, and back", async () => {
		const read = async () => {
			const { text } = await use("get_recipe", { recipe: "carbonara", to_change: true });
			return JSON.parse(text.slice(text.lastIndexOf("\n") + 1));
		};
		const recipe = await read();
		recipe.ingredients[1].amount = 200;
		const saved = await use("change_recipe", { version: 0, recipe });
		expect(saved.text).toContain("Guanciale 150 g → 200 g");
		expect(versions).toMatchObject([{ version: 1, by: "ada" }]);
		expect((await use("get_recipe", { recipe: "carbonara" })).text).toMatch(
			/the household's own version 1 · id carbonara/,
		);
		expect((await use("recipe_history", { recipe: "carbonara" })).text).toContain("· ada ·");
		const old = await use("recipe_history", { recipe: "carbonara", version: 0 });
		expect(old.text).toContain('"amount":150');
		expect((await use("recipe_history", { recipe: "carbonara", version: 9 })).isError).toBe(true);

		await use("restore_recipe", { recipe: "carbonara", version: 0 });
		expect((await read()).ingredients[1].amount).toBe(150);
		// Who did it can't be said, and a picture can't be set.
		for (const more of [{ person: "zoe" }, { recipe: { ...recipe, image: "x.svg" } }])
			expect((await use("change_recipe", { version: 2, recipe, ...more })).isError).toBe(true);
		expect(versions).toHaveLength(2);
	});

	it("adds a recipe with an ingredient of its own, gives it all back, and hides it", async () => {
		const seitan = { key: "seitan", name: "Seitan", unit: "g", aisle: "Pantry" };
		const recipe = {
			title: "Seitan Tacos",
			author: "Ada",
			servings: 2,
			ingredients: [{ ingredient: "seitan", amount: 300, unit: "g" }],
			steps: ["Fold."],
		};
		const added = await use("add_recipe", { recipe, new_ingredients: [seitan] });
		expect(added).toMatchObject({ isError: false });
		const id = "seitan_tacos-new1";
		const whole = await use("get_recipe", { recipe: id, to_change: true });
		expect(whole.text).toContain('own ingredients in it: {"seitan-new1":{"name":"Seitan"');
		await use("add_meals", { meals: [{ recipe: id, day: "today" }] });
		expect((await use("get_week")).text).toContain("Seitan 300 g");

		await use("hide_recipe", { recipe: id });
		expect((await use("search_recipes")).text).not.toContain(id);
		expect((await use("search_recipes", { hidden: true })).text).toContain("1 of 1 hidden recipes");
		const again = await use("add_meals", { meals: [{ recipe: id, day: "tomorrow" }] });
		expect(again).toMatchObject({ isError: true, text: expect.stringContaining("is hidden") });
		// Soap is no ingredient of a recipe.
		const soap = { ...seitan, aisle: "Household" };
		expect((await use("add_recipe", { recipe, new_ingredients: [soap] })).isError).toBe(true);
	});

	it("says when the household's own version can't be read", async () => {
		own = { ...own, recipes: [{ id: "carbonara", version: 3, hidden: false, recipe: "{" }] };
		const { text } = await use("get_recipe", { recipe: "carbonara", to_change: true });
		expect(text).toContain("version 3 can't be read");
		expect((await use("search_recipes")).text).toContain("can't be read: recipe carbonara");
		expect(text).toContain("Version 3, as change_recipe takes it");
	});

	it("says so when a tool fails, instead of breaking the connection", async () => {
		const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
		const { versions } = tools;
		tools.versions = () => Promise.reject(new Error("no such method"));
		const { text, isError } = await use("recipe_history", { recipe: "carbonara" });
		expect(isError).toBe(true);
		expect(text).toContain("try again");
		tools.versions = versions;
		quiet.mockRestore();
	});

	it("lists its tools, with what they take, and says which ones change something", async () => {
		const { tools } = (await send(ask("tools/list"))).answer.result;
		type Listed = {
			name: string;
			annotations: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint?: boolean };
		};
		const hints = tools.map(({ name, annotations }: Listed) => [
			name,
			annotations.readOnlyHint,
			annotations.destructiveHint,
			annotations.idempotentHint,
		]);
		expect(hints).toEqual([
			["get_week", true, false, undefined],
			["get_groceries", true, false, undefined],
			["get_history", true, false, undefined],
			["search_recipes", true, false, undefined],
			["get_recipe", true, false, undefined],
			["find_ingredients", true, false, undefined],
			["change_recipe", false, false, true],
			["add_recipe", false, false, true],
			["hide_recipe", false, true, true],
			["recipe_history", true, false, undefined],
			["restore_recipe", false, false, true],
			["add_meals", false, false, true],
			["update_meal", false, true, true],
			["change_meal", false, true, true],
			["remove_meal", false, true, true],
			["add_groceries", false, true, true],
			["remove_grocery", false, true, true],
			["get_cooking", true, false, undefined],
			["start_cooking", false, true, true],
			["mark_step", false, false, true],
			["set_timer", false, false, true],
			["stop_timer", false, true, true],
			["finish_cooking", false, true, true],
		]);
		for (const { title, description, inputSchema } of tools) {
			expect(title && description).toBeTruthy();
			expect(inputSchema).toMatchObject({ type: "object", additionalProperties: false });
		}
		expect(tools[3].inputSchema.properties.tags.items.enum).toContain("quick");
	});

	it("cooks a recipe step by step", async () => {
		expect((await use("start_cooking", { recipe: "lasagna" })).text).toContain("oven 180 °C");
		for (const step of [0, 1, 2, 3]) await use("mark_step", { step });
		const { text } = await use("mark_step", { step: 4 });
		for (const now of ["Step 5 of 12 · Ragù", "Step 6 of 12 · Béchamel"])
			expect(text).toContain(now);
		expect(await use("set_timer")).toMatchObject({ isError: true }); // which one?
		expect((await use("set_timer", { name: "Ragù" })).text).toMatch(
			/^Started: Ragù\. Timers: Ragù, 1 h 30 min left/,
		);
		expect((await use("get_cooking", { all_steps: true })).text).toContain("Step 12 of 12");
		expect(await use("set_timer", { minutes: 0 })).toMatchObject({ isError: true });
		expect((await use("stop_timer", { name: "Ragù" })).text).toContain("No timers.");
		expect((await use("finish_cooking")).text).toContain("Finished: Lasagna");
	});

	it("tells Claude when to ask before it removes something", async () => {
		const { tools } = (await send(ask("tools/list"))).answer.result;
		const { description } = tools.find(({ name }: { name: string }) => name === "remove_meal");
		expect(description).toContain("One meal the person named, without ingredient changes: remove");
		expect(description).toMatch(/more than one meal.*shows as changed, always ask first/);
	});

	it("adds, changes and removes a meal", async () => {
		const meals = [{ recipe: "carbonara", day: "today" }];
		expect((await use("add_meals", { meals })).text).toContain(
			"Added: Spaghetti Carbonara, serves 4 · Mon 28 Dec 2026",
		);
		expect((await use("update_meal", { meal: "new", servings: 2 })).text).toContain("now serves 2");
		expect((await use("get_week")).text).toContain("Spaghetti Carbonara, serves 2");
		expect((await use("remove_meal", { meal: "new" })).text).toContain("Removed");
		expect(household.shared.plan).toEqual(EMPTY_PLAN);
		for (const servings of [0, 2.5, 1000])
			expect(await use("update_meal", { meal: "new", servings })).toMatchObject({ isError: true });
	});

	it("puts something on the grocery list, shows it and takes it off", async () => {
		plan({ do: "addMeal", id: "m1", date: "2026-12-30", recipe: "carbonara" });
		const items = [{ name: "milk", quantity: "2 l" }, { name: "candles" }];
		expect((await use("add_groceries", { items })).text).toBe("Added: Milk 2 l\nAdded: Candles");
		const all = (await use("get_groceries")).text;
		expect(all).toMatch(/- Milk 2 l$/m);
		expect(all).toMatch(/- Spaghetti 320 g · Spaghetti Carbonara$/m);
		expect((await use("get_groceries", { days: 2 })).text).not.toContain("Spaghetti");
		expect((await use("remove_grocery", { name: "milk" })).text).toBe("Removed: Milk 2 l");
		expect(await use("remove_grocery", { name: "spaghetti" })).toMatchObject({ isError: true });
		for (const wrong of [{ items: [] }, { items: [{ name: " " }] }])
			expect(await use("add_groceries", wrong)).toMatchObject({ isError: true });
		expect(await use("get_groceries", { days: 0 })).toMatchObject({ isError: true });
	});

	it("shows a meal's ingredient changes, and names them again when it is removed", async () => {
		plan({ do: "addMeal", id: "m1", date: "2026-12-28", recipe: "carbonara" });
		plan({
			do: "changeMeal",
			id: "m1",
			change: { kind: "swapFree", key: "guanciale", name: "Bacon", quantity: null },
		});
		const changed = "serves 4, changed (Bacon instead of Guanciale)";
		expect((await use("get_week")).text).toContain(changed);
		const { text } = await use("remove_meal", { meal: "m1" });
		expect(text).toContain(changed);
		expect(text).toContain("Its ingredient changes went with it");
	});

	it("changes the ingredients of one meal, and not the recipe", async () => {
		plan({ do: "addMeal", id: "m1", date: "2026-12-28", recipe: "carbonara", servings: 2 });
		const changes = [{ do: "set", ingredient: "guanciale", quantity: "175 g" }];
		expect((await use("change_meal", { meal: "m1", changes })).text).toContain(
			"Changed: Spaghetti Carbonara, serves 2, changed (Guanciale 175 g)",
		);
		expect((await use("get_groceries")).text).toMatch(/- Guanciale 175 g/);
		expect((await use("get_recipe", { recipe: "carbonara" })).text).not.toContain("175 g");
		for (const wrong of [
			[],
			[{ do: "set", ingredient: "egg" }],
			[{ do: "burn", ingredient: "egg" }],
		])
			expect(await use("change_meal", { meal: "m1", changes: wrong })).toMatchObject({
				isError: true,
			});
	});

	it("shows the plan, by the day it is in Zurich", async () => {
		plan({ do: "addMeal", id: "old", date: "2026-12-27", recipe: "lasagna" });
		plan({ do: "addMeal", id: "m1", date: "2026-12-28", recipe: "carbonara", servings: 2 });
		const { text, isError } = await use("get_week");
		expect(isError).toBe(false);
		expect(text).toContain("Today is Mon 28 Dec 2026 (2026-12-28).");
		expect(text).toContain("Spaghetti Carbonara, serves 2 · 6 of 6 to buy: Guanciale 75 g");
		expect(text).not.toContain("Lasagna");
	});

	it("goes by the day it is where the household is", async () => {
		timeZone = "America/New_York";
		expect((await use("get_week")).text).toContain("Today is Sun 27 Dec 2026");
		timeZone = "Europe/Zurich";
	});

	it("says that the plan ends with the groceries for no day, and shows them", async () => {
		plan({ do: "addExtra", id: "x", item: { kind: "custom", name: "Candles", quantity: "4" } });
		const { tools } = (await send(ask("tools/list"))).answer.result;
		expect(tools[0].description).toContain("groceries that are for no day");
		expect((await use("get_week")).text).toMatch(/Also to buy, for no day:\n- Candles 4$/);
	});

	it("finds recipes, and says when they were cooked: yesterday, or long ago", async () => {
		plan({ do: "addMeal", id: "old", date: "2026-12-27", recipe: "lasagna" });
		household.recorded = [
			{ id: "x", date: "2026-11-02", recipe: "tiramisu", title: "Tiramisù", servings: 6 },
			{ id: "y", date: "2026-11-01", recipe: "lasagna", title: "Lasagna", servings: 6 },
		];
		expect((await use("search_recipes", { words: "lasagna" })).text).toContain(
			"last cooked Sun 27 Dec 2026",
		);
		expect((await use("search_recipes", { words: "tiramisu" })).text).toContain(
			"last cooked Mon 2 Nov 2026",
		);
	});

	it("says what was cooked, from the records and the last days of the plan", async () => {
		plan({ do: "addMeal", id: "old", date: "2026-12-27", recipe: "lasagna", servings: 2 });
		household.recorded = [
			{ id: "y", date: "2026-11-01", recipe: "lasagna", title: "Lasagna", servings: 6 },
		];
		const { text } = await use("get_history", { recipe: "lasagna" });
		expect(text).toContain("2 meals cooked");
		expect(text).toContain("Lasagna, serves 2");
		expect((await use("get_history")).text).toContain("1 meal cooked");
		expect((await use("get_history", { from: "last week" })).isError).toBe(true);
	});

	it("explains a mistake so that it can be corrected", async () => {
		const tag = await use("search_recipes", { tags: ["fast"] });
		expect(tag.isError).toBe(true);
		expect(tag.text).toContain("quick");
		expect(await use("get_recipe", { recipe: "carbonnara" })).toMatchObject({ isError: true });
		expect((await use("get_week", { days: 3 })).isError).toBe(true);
	});

	it("says so when it can't do what is asked", async () => {
		const code = async (body: unknown) => (await send(body)).answer.error.code;
		expect(await code(ask("tools/call", { name: "delete_everything" }))).toBe(-32602);
		expect(await code(ask("resources/list"))).toBe(-32601);
		expect(await code([ask("ping")])).toBe(-32600);
		expect(await code("not json")).toBe(-32700);
	});

	it("takes only JSON, sent by POST, in a version it speaks, and not from another site", async () => {
		const status = async (headers: Record<string, string>, method?: string) =>
			(await send(ask("ping"), headers, method)).status;
		expect(await status({ "MCP-Protocol-Version": "2025-11-25" })).toBe(200);
		expect(await status({ Origin: "https://claude.ai" })).toBe(200);
		expect(await status({ Origin: "https://menu-lock.example" })).toBe(200);
		expect(await status({ Origin: "https://evil.example" })).toBe(403);
		expect(await status({ "Content-Type": "text/plain" })).toBe(415);
		expect(await status({ "MCP-Protocol-Version": "2026-07-28" })).toBe(400);
		expect(await status({}, "GET")).toBe(405);
	});
});
