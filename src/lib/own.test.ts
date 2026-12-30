import { describe, expect, it } from "vitest";
import { DICTIONARY, fixtureData, recipeFile } from "./fixtures";
import { countOwn, NO_OWN, type Own, type OwnRecipe, readChanges, readOwn, withOwn } from "./own";

const shared = fixtureData([
	recipeFile("dal", 4, [{ ingredient: "onion", amount: 1 }], { image: "dal.svg" }),
	recipeFile("carbonara", 4, [{ ingredient: "guanciale", amount: 150, unit: "g" }]),
]);
const raw = (id: string, ingredient: string, more = {}) =>
	recipeFile(id, 2, [{ ingredient, amount: 200, unit: "g" }], more).json;
const entry = (id: string, recipe: unknown, more: Partial<OwnRecipe> = {}): OwnRecipe => ({
	id,
	version: 1,
	hidden: false,
	recipe,
	...more,
});
const own = (recipes: unknown[], ingredients = {}): Own => ({ rev: "1", recipes, ingredients });
const seitan = { "seitan-x1y2": { name: "Seitan", unit: "g", aisle: "Pantry" } };
const ids = (of: Own) => withOwn(shared, of).data.recipes.map(({ id }) => id);

describe("withOwn", () => {
	it("changes nothing when there are none", () => {
		expect(withOwn(shared, NO_OWN)).toEqual({ data: shared, marks: new Map(), problems: [] });
		expect(withOwn(shared, NO_OWN).data).toBe(shared);
	});

	it("puts a version in the place of the shared recipe, with that one's picture", () => {
		const { data, problems } = withOwn(shared, own([entry("dal", raw("dal", "guanciale"))]));
		expect(problems).toEqual([]);
		expect(data.recipes.map(({ id }) => id)).toEqual(["carbonara", "dal"]);
		const dal = data.recipeById.get("dal");
		expect(dal).toMatchObject({ servings: 2, image: "dal.svg", vegetarian: false });
		expect(dal?.lines[0]).toMatchObject({ key: "guanciale", perServing: 100 });
		expect(shared.recipeById.get("dal")?.servings).toBe(4);
	});

	it("adds new recipes in their place in the list, with the household's own ingredients", () => {
		const made = entry("bowl-k3f9", raw("bowl-k3f9", "seitan-x1y2", { image: "gone.svg" }));
		const { data, problems } = withOwn(shared, own([made], seitan));
		expect(problems).toEqual([]);
		expect(data.recipes.map(({ id }) => id)).toEqual(["bowl-k3f9", "carbonara", "dal"]);
		expect(data.recipeById.get("bowl-k3f9")).toMatchObject({ image: "placeholder.svg" });
		expect(data.dictionary.entries.get("seitan-x1y2")?.name).toBe("Seitan");
		expect(data.dictionary.index.get("seitan")).toBe("seitan-x1y2");
	});

	it("reads the names recipe files used before, and those they use now", () => {
		const read = (times: object, count: object) => {
			const paneer = { "paneer-x1y2": { name: "Paneer", unit: "g", aisle: "Pantry", count } };
			const line = [{ ingredient: "paneer-x1y2", amount: 2, unit: "block" }];
			const { json } = recipeFile("bowl-k3f9", 2, line, times);
			const { data, problems } = withOwn(shared, own([entry("bowl-k3f9", json)], paneer));
			expect(problems).toEqual([]);
			return [data.recipeById.get("bowl-k3f9"), data.dictionary.entries.get("paneer-x1y2")];
		};
		const now = read({ prep_time: 5, cook_time: 10 }, { label: "block", per_piece: 200 });
		expect(read({ prepTime: 5, cookTime: 10 }, { label: "block", perPiece: 200 })).toEqual(now);
		expect(now).toMatchObject([{ totalTime: 15 }, { count: { per_piece: 200 } }]);
	});

	it("says of each where it comes from, and who changed it last", () => {
		const said = { date: "2026-12-28", by: "Ada" };
		const { marks } = withOwn(
			shared,
			own(
				[
					entry("bowl-k3f9", raw("bowl-k3f9", "seitan-x1y2"), said),
					entry("dal", raw("dal", "guanciale"), { version: 3, date: "soon" }),
				],
				seitan,
			),
		);
		expect(marks.get("bowl-k3f9")).toEqual({ kind: "new", version: 1, shared: false, ...said });
		// A date that can't be read is left out, not the recipe.
		expect(marks.get("dal")).toMatchObject({ kind: "version", version: 3, shared: true });
		expect(marks.get("dal")?.date).toBeUndefined();
		expect(marks.has("carbonara")).toBe(false);

		const kind = (...of: Parameters<typeof entry>) =>
			withOwn(shared, own([entry(...of)])).marks.get("dal")?.kind;
		expect(kind("dal", null, { version: 2 })).toBe("original");
		expect(kind("dal", { title: 7 })).toBe("unreadable");
		expect(kind("dal", raw("dal", "nothing"))).toBe("unreadable");
		expect(kind("dal", null, { hidden: true })).toBe("hidden");
	});

	it("counts what the household has of its own, and what it changed or deleted", () => {
		const { marks } = withOwn(
			shared,
			own(
				[
					entry("bowl-k3f9", raw("bowl-k3f9", "seitan-x1y2")),
					entry("soup-k3f9", raw("soup-k3f9", "onion"), { hidden: true }),
					entry("dal", null, { hidden: true }),
					entry("carbonara", null), // the original again
				],
				seitan,
			),
		);
		expect(countOwn(marks)).toEqual({ own: 2, changed: 1 });
		expect(countOwn(new Map())).toEqual({ own: 0, changed: 0 });
	});

	it("never replaces a shared ingredient", () => {
		const other = { onion: { name: "Onion", unit: "pcs", aisle: "Fish" } };
		const { data } = withOwn(shared, own([], other));
		expect(data.dictionary.entries.get("onion")).toEqual(DICTIONARY.onion);
	});

	it("hides a recipe from the list, but still knows it", () => {
		const hidden = own([entry("dal", null, { hidden: true })]);
		expect(ids(hidden)).toEqual(["carbonara"]);
		expect(withOwn(shared, hidden).data.recipeById.get("dal")?.servings).toBe(4);
	});

	it("goes back to the shared recipe as it is now", () => {
		const { data, problems } = withOwn(shared, own([entry("dal", null, { version: 2 })]));
		expect(data.recipeById.get("dal")).toBe(shared.recipeById.get("dal"));
		expect(problems).toEqual([]);
	});

	it("leaves out what can't be read, says so, and keeps the rest", () => {
		const { data, problems } = withOwn(
			shared,
			own(
				[
					"nonsense",
					entry("dal", "{ broken"),
					entry("carbonara", raw("carbonara", "unobtainium")),
					entry("lost-a1b2", null),
					entry("bad-a1b2", { ...(raw("x", "onion") as object), servings: 0 }),
					entry("good-a1b2", raw("good-a1b2", "onion")),
				],
				{ "odd-a1b2": { name: "Odd", unit: "bushel", aisle: "Pantry" } },
			),
		);
		expect(data.recipes.map(({ id }) => id)).toEqual(["carbonara", "dal", "good-a1b2"]);
		expect(data.recipeById.get("dal")).toBe(shared.recipeById.get("dal"));
		expect(problems).toEqual([
			"ingredient odd-a1b2: check unit",
			"recipe 1: check all of it",
			"recipe dal: check all of it",
			'recipe carbonara: no ingredient "unobtainium"',
			"recipe lost-a1b2: there is no shared one",
			"recipe bad-a1b2: check servings",
		]);
	});

	it("reads a step without the details it can't read", () => {
		const steps = [
			"Mix.",
			{
				text: "Fry.",
				uses: [
					{ ingredient: "onion", share: 0.5, note: 4, cut: "thin" },
					{ ingredient: 7 },
					"salt",
				],
				tools: ["pan", "wok"],
				oven: "hot",
				time: { minutes: 5, max_minutes: "long", mood: "calm" },
				hold: "long",
				speed: 3,
			},
		];
		const { data, problems } = withOwn(shared, own([entry("dal", raw("dal", "onion", { steps }))]));
		expect(problems).toEqual([]);
		expect(data.recipeById.get("dal")?.steps).toEqual([
			{ text: "Mix." },
			{
				text: "Fry.",
				uses: [{ ingredient: "onion", share: 0.5 }],
				tools: ["pan"],
				time: { minutes: 5 },
			},
		]);
	});

	it("reads what a newer app wrote, without what it doesn't know", () => {
		const recipe = raw("dal", "onion", { rating: 5 }) as { ingredients: object[] };
		recipe.ingredients = recipe.ingredients.map((line) => ({ ...line, brand: "x" }));
		const newer = own([{ ...entry("dal", recipe), colour: "red" }]);
		expect(withOwn(shared, newer).problems).toEqual([]);
		expect(withOwn(shared, newer).data.recipeById.get("dal")?.servings).toBe(2);
	});
});

it("readOwn takes only what has the right shape", () => {
	const good = own([entry("dal", null)], seitan);
	expect(readOwn(JSON.parse(JSON.stringify(good)))).toEqual(good);
	for (const bad of [null, "x", [], { rev: 1 }, { rev: "1", recipes: {} }])
		expect(readOwn(bad)).toBeNull();
});

it("readChanges takes the list of changes, and nothing else", () => {
	const changes = [{ version: 1, date: "2026-12-28", by: "Ada", what: "New recipe" }];
	expect(readChanges({ changes })).toEqual(changes);
	// What a server that doesn't know the question answers.
	for (const other of [null, { type: "state", rev: 1 }, { changes: [{ version: 1 }] }])
		expect(readChanges(other)).toBeNull();
});
