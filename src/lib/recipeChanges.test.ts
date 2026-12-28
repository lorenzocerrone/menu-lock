import { describe, expect, it } from "vitest";
import { DATA } from "../dataset";
import type { RecipeLine } from "./data";
import { applyEdit } from "./edits";
import { addMeal, fixtureData, idAt, recipeFile, setChanges } from "./fixtures";
import { type Own, withOwn } from "./own";
import { EMPTY_PLAN, type Plan } from "./plan";
import {
	compareRecipes,
	describeHistory,
	findIngredients,
	planVersion,
	type RecipeWish,
	readVersion,
	toWritten,
	type Version,
	type WrittenRecipe,
	writtenSchema,
} from "./recipeChanges";

const TODAY = "2026-10-25"; // a Sunday
const shared = fixtureData([
	recipeFile("pasta", 4, [
		{ ingredient: "guanciale", amount: 150, unit: "g", note: "in strips" },
		{ ingredient: "garlic", amount: 2, unit: "cloves" },
		{ ingredient: "egg", amount: 4 },
		{ ingredient: "salt" },
	]),
	recipeFile("dal", 4, [{ ingredient: "onion", amount: 1 }]),
]);

/** A household whose recipes change, as the server keeps them. */
function household(plan: Plan = EMPTY_PLAN) {
	let versions: (Version & { id: string })[] = [];
	const newest = () => new Map(versions.map((version) => [version.id, version]));
	const own = (): Own => ({ rev: "1", recipes: [...newest().values()], ingredients: {} });
	const data = () => withOwn(shared, own()).data;
	const ask = (wish: RecipeWish, by = "Ada") => {
		const planned = planVersion(wish, {
			shared,
			data: data(),
			versionsOf: (id) => versions.filter((version) => version.id === id),
			plan,
			today: TODAY,
		});
		if (planned.save) versions = [...versions, { ...planned.save, date: TODAY, by }];
		plan = planned.edits.reduce(applyEdit, { plan, ticks: {}, purchases: [] }).plan;
		return planned;
	};
	const recipe = (id = "pasta") => {
		const found = data().recipeById.get(id);
		if (!found) throw new Error(`no ${id}`);
		return found;
	};
	/** Changes the recipe as it is now. */
	const change = (version: number, more: object, by?: string) =>
		ask(
			{ do: "change", version, recipe: { ...toWritten(recipe()), ...more } as WrittenRecipe },
			by,
		);
	const restore = (version: number) => ask({ do: "restore", recipe: "pasta", version });
	return { ask, change, restore, recipe, versions: () => versions, plan: () => plan };
}
const lines = (guanciale: number, ...more: object[]) => [
	{ ingredient: "guanciale", amount: guanciale, unit: "g", note: "in strips" },
	{ ingredient: "garlic", amount: 2, unit: "cloves" },
	{ ingredient: "egg", amount: 4 },
	{ ingredient: "salt" },
	...more,
];

describe("changing a recipe for good", () => {
	it("saves the whole recipe with what changed, and says how to undo it", () => {
		const h = household(addMeal(EMPTY_PLAN, "2026-10-26", "pasta"));
		const { text, save } = h.change(0, { ingredients: lines(200) });
		expect(text).toBe(
			[
				"Saved PASTA, serves 4, version 1: Guanciale 150 g → 200 g",
				"It is planned Mon 26: that and the grocery list follow.",
				"To undo: restore_recipe with version 0.",
			].join("\n"),
		);
		expect(save?.recipe).toMatchObject({ id: "pasta", steps: ["Cook."] });
		expect(h.recipe().lines[0]?.amount).toBe(200);
	});

	it("does nothing when it is already so, also when the same call comes again", () => {
		const h = household();
		expect(h.change(0, {}).text).toBe("Already so: PASTA, serves 4, the original");
		const wish = { ingredients: lines(200) };
		h.change(0, wish);
		expect(h.change(0, wish)).toMatchObject({ text: "Already so: PASTA, serves 4, version 1" });
		expect(h.versions()).toHaveLength(1);
	});

	it("refuses a change made from an older version, with who changed what since", () => {
		const h = household();
		h.change(0, { ingredients: lines(200) }, "Zoe");
		const { text, failed } = h.change(0, { title: "Carbonara" });
		expect(failed).toBe(true);
		expect(text).toContain("made from version 0, and the recipe is at version 1");
		expect(text).toContain("Zoe · Guanciale 150 g → 200 g");
		expect(text).toContain('"amount":200');
		expect(h.versions()).toHaveLength(1);
		expect(h.change(7, { title: "Carbonara" }).failed).toBe(true);
	});

	it("says everything that is wrong at once, and saves nothing", () => {
		const h = household();
		const { text, failed } = h.change(0, {
			ingredients: [{ ingredient: "eggs" }, { ingredient: "guancial" }, { ingredient: "xyzzy" }],
		});
		expect(failed).toBe(true);
		expect(text).toContain('"eggs" is not an ingredient\'s key: use "egg".');
		expect(text).toContain('There is no ingredient "guancial". Close to it: guanciale.');
		expect(text).toContain('There is no ingredient "xyzzy". find_ingredients looks for one.');
		expect(h.change(0, { tags: ["vegetarian"] }).text).toContain("it is computed");
		expect(h.change(0, { steps: ["x".repeat(30_000)] }).text).toContain("too long");
		expect(h.change(0, { id: "pesto" }).text).toContain('No recipe has the id "pesto"');
		expect(h.versions()).toEqual([]);
	});

	it("converts the amounts set by hand on planned meals when the servings change (#44)", () => {
		let plan = addMeal(EMPTY_PLAN, TODAY, "pasta", 4);
		plan = setChanges(plan, TODAY, 0, [
			{ kind: "set", key: "guanciale", amount: 200, unit: "g" },
			{ kind: "swap", key: "egg", for: "lemon" },
			{ kind: "add", key: "milk", amount: 100, unit: "ml" },
			{ kind: "skip", key: "salt" },
		]);
		plan = setChanges(addMeal(plan, TODAY, "dal"), TODAY, 1, [
			{ kind: "set", key: "onion", amount: 2 },
		]);
		const h = household(plan);
		const { text } = h.change(0, { servings: 2, ingredients: lines(75) });
		expect(text).toContain("serves 4 → 2; Guanciale 150 g → 75 g");
		expect(text).toContain("were converted");
		const amounts = (at: number) => {
			const meal = h.plan().dates[TODAY]?.[at];
			return meal && "changes" in meal
				? meal.changes?.map((c) => [c.kind, "amount" in c ? c.amount : null])
				: null;
		};
		expect(new Map(amounts(0) as [string, number][])).toEqual(
			new Map([
				["set", 100],
				["swap", null],
				["add", 50],
				["skip", null],
			]),
		);
		expect(amounts(1)).toEqual([["set", 2]]);
		expect(idAt(h.plan(), TODAY, 0)).toBe(idAt(plan, TODAY, 0));
		h.restore(0);
		expect(new Map(amounts(0) as [string, number][]).get("set")).toBe(200);
	});
});

describe("going back", () => {
	it("makes a new version that equals the old one, which can be undone too", () => {
		const h = household();
		h.change(0, { ingredients: lines(200) });
		h.change(1, { title: "Carbonara" });
		const back = h.restore(1);
		expect(back.text).toContain("version 3: Back to version 1: title Carbonara → PASTA");
		expect(h.recipe()).toMatchObject({ title: "PASTA" });
		expect(h.recipe().lines[0]?.amount).toBe(200);
		h.restore(2);
		expect(h.recipe().title).toBe("Carbonara");
	});

	it("goes back to the shared recipe with 0, and follows it from then on", () => {
		const h = household();
		expect(h.restore(0).text).toContain("Already so");
		h.change(0, { ingredients: lines(200) });
		const { text, save } = h.restore(0);
		expect(text).toContain("Back to the original: Guanciale 200 g → 150 g");
		expect(save).toMatchObject({ version: 2, recipe: null });
		expect(h.recipe()).toBe(shared.recipeById.get("pasta"));
		expect(h.restore(0)).toMatchObject({ text: "Already so: PASTA, serves 4, version 2" });
		expect(h.restore(2).save).toBeUndefined();
	});

	it("says when there is no such version or recipe", () => {
		const h = household();
		expect(h.restore(5)).toMatchObject({ failed: true, edits: [] });
		expect(h.ask({ do: "restore", recipe: "pesto", version: 0 }).failed).toBe(true);
	});
});

it("every shared recipe is the same after being written and read again", () => {
	for (const recipe of DATA.recipes) {
		const written = toWritten(recipe);
		expect(writtenSchema.safeParse(written).success, recipe.id).toBe(true);
		const again = readVersion(JSON.parse(JSON.stringify(written)), recipe.id, DATA);
		expect(again, recipe.id).toEqual({ ...recipe, image: "placeholder.svg" });
	}
});

it("compareRecipes says each difference in a few words", () => {
	const before = shared.recipeById.get("pasta");
	if (!before) throw new Error("no pasta");
	const [guanciale, garlic, egg, salt] = before.lines as [
		RecipeLine,
		RecipeLine,
		RecipeLine,
		RecipeLine,
	];
	const compare = (more: object) => compareRecipes(before, { ...before, ...more });
	expect(compare({})).toEqual([]);
	expect(compare({ cuisine: "Italian", tags: ["quick"], description: "Good." })).toEqual([
		"description changed",
		"cuisine none → Italian",
		"tags none → quick",
	]);
	expect(compare({ cookTime: 20 })).toEqual(["time none → 20 min cook"]);
	expect(compare({ steps: ["Cook well."] })).toEqual(["step 1 changed"]);
	expect(compare({ steps: ["Cook.", "Eat."] })).toEqual(["1 step → 2"]);
	expect(compare({ lines: [garlic, guanciale, egg, salt] })).toEqual([
		"ingredients in another order",
	]);
	const { note: _, ...plain } = guanciale;
	expect(compare({ lines: [plain, { ...garlic, amount: 3 }, salt, { ...egg, key: "x" }] })).toEqual(
		["Guanciale: in strips → no note", "Garlic 2 cloves → 3 cloves", "added Egg 4", "without Egg"],
	);
	// Twice in a recipe: each is compared with its own.
	const twice = { ...before, lines: [egg, { ...egg, amount: 1 }] };
	expect(compareRecipes(twice, { ...twice, lines: [egg, { ...egg, amount: 2 }] })).toEqual([
		"Egg 1 → 2",
	]);
});

it("the history has every version, newest first, and the original", () => {
	const h = household();
	expect(describeHistory(h.recipe(), [], shared).text).toMatch(/^PASTA was never changed/);
	h.change(0, { title: "Carbonara" });
	h.change(1, { title: "Gricia" }, "Zoe");
	expect(describeHistory(h.recipe(), h.versions(), shared).text.split("\n")).toEqual([
		"Gricia (id pasta) is at version 2:",
		"- version 2 · Sun 25 Oct 2026 (2026-10-25) · Zoe · title Carbonara → Gricia",
		"- version 1 · Sun 25 Oct 2026 (2026-10-25) · Ada · title PASTA → Carbonara",
		"- version 0 · the original, as it is in menu.lock now",
	]);
});

it("findIngredients gives the key and the units, or the nearest ones", () => {
	const { text } = findIngredients(["Garlic", "canned tomatoes", "guancial", "xyzzy"], shared);
	expect(text.split("\n")).toEqual([
		'"Garlic": Garlic · key garlic · bought in g · 1 clove is 4 g · Produce',
		'"canned tomatoes": Chopped tomatoes · key chopped_tomatoes · bought in pcs · 1 can is 400 g · Pantry',
		'"guancial": there is none by that name. The nearest:',
		"- Guanciale · key guanciale · bought in g · Meat",
		'"xyzzy": there is none, and nothing like it.',
	]);
});
