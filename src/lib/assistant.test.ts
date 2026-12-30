import { describe, expect, it } from "vitest";
import {
	describeCooked,
	describeGroceries,
	describeWeek,
	noSuchRecipe,
	searchRecipes,
	showRecipe,
} from "./assistant";
import { ingredientsNamed } from "./data";
import { addDays } from "./dates";
import type { Shared } from "./edits";
import { addExtra, addItem, addMeal, fixtureData, recipeFile } from "./fixtures";
import type { CookedMeal } from "./history";
import { EMPTY_PLAN, type Plan, setChanges } from "./plan";

const TODAY = "2026-10-25"; // a Sunday
const d = (n: number) => addDays(TODAY, n);
const data = fixtureData([
	recipeFile(
		"dal",
		4,
		[
			{ ingredient: "onion", amount: 1, note: "sliced" },
			{ ingredient: "salt", optional: true },
		],
		{ title: "Daal à la crème", tags: ["quick"], prep_time: 5, cook_time: 15, cuisine: "Indian" },
	),
	recipeFile(
		"fish_pie",
		4,
		[
			{ ingredient: "salmon", amount: 500, unit: "g" },
			{ ingredient: "scallion", amount: 2 },
		],
		{ title: "Fish pie", description: "Creamy.", cook_time: 60 },
	),
]);
const shared = (plan: Plan, ticks: Shared["ticks"] = {}): Shared => ({
	plan,
	ticks,
	purchases: [],
});

describe("the week, for an AI app", () => {
	it("has each meal from today on with what is left to buy, and the free days", () => {
		const plan = addMeal(addMeal(addMeal(EMPTY_PLAN, d(-1), "dal"), d(0), "dal", 2), d(9), "dal");
		const [head, ...days] = describeWeek(
			shared(plan, { onion: { total: 75 } }),
			TODAY,
			data,
		).text.split("\n\n");
		expect(head).toBe("Today is Sun 25 Oct 2026 (2026-10-25).");
		expect(days).toHaveLength(8); // seven days, and the later one with a meal
		expect(days[0]).toMatch(
			/^Sun 25 Oct 2026 \(2026-10-25\)\n- Daal à la crème, serves 2 · 1 of 2 to buy: Salt to taste \(optional\) · id \S+$/,
		);
		expect(days[1]).toBe("Mon 26 Oct 2026 (2026-10-26)\n- nothing planned");
		expect(days[7]).toMatch(/^Tue 3 Nov 2026 .*\n- Daal/);
	});

	it("says what was changed for a meal, and shows extras and unknown recipes", () => {
		let plan = addMeal(EMPTY_PLAN, d(0), "dal");
		const id = plan.dates[TODAY]?.[0]?.id ?? "";
		plan = setChanges(plan, id, [
			{ kind: "skip", key: "salt" },
			{ kind: "swap", key: "onion", for: "scallion", amount: 4 },
			{ kind: "add", key: "egg", amount: 2 },
		]);
		plan = addMeal(plan, d(0), "gone");
		plan = addItem(plan, d(0), { kind: "custom", name: "Leftover pizza", quantity: null }, false);
		const { text } = describeWeek(shared(plan), TODAY, data);
		expect(text).toContain("changed (without Salt, Scallion 4 instead of Onion, with Egg 2)");
		expect(text).toContain("- Unknown recipe (gone) · id ");
		expect(text).toContain("- Leftover pizza, extra, plan only · id ");
	});
});

describe("the groceries for no meal, for an AI app", () => {
	const last = (plan: Plan, ticks?: Shared["ticks"]) =>
		describeWeek(shared(plan, ticks), TODAY, data).text.split("\n\n").at(-1);

	it("ends the week, each with how much, added up as on the grocery list", () => {
		let plan = addMeal(EMPTY_PLAN, d(0), "dal");
		plan = addExtra(plan, { kind: "custom", name: "candles", quantity: null });
		plan = addExtra(plan, { kind: "catalog", key: "milk", amount: 1, unit: "l" });
		plan = addExtra(plan, { kind: "catalog", key: "milk", amount: 500, unit: "ml" });
		plan = addExtra(plan, { kind: "custom", name: "Napkins", quantity: "2 packs" });
		expect(last(plan)).toBe("Also to buy, for no day:\n- Milk 1.5 l\n- Candles\n- Napkins 2 packs");
	});

	it("has what is still to buy although a meal's own was bought", () => {
		const plan = addExtra(addMeal(EMPTY_PLAN, d(0), "dal"), {
			kind: "catalog",
			key: "onion",
			amount: 2,
		});
		expect(last(plan, { onion: { total: 150 }, salt: {} })).toBe(
			"Also to buy, for no day:\n- Onion 300 g",
		);
	});

	it("is left out when there are none, and an extra on a day stays with its day", () => {
		const candles = { kind: "custom", name: "Candles", quantity: null } as const;
		const plan = addItem(EMPTY_PLAN, d(0), candles, true);
		const { text } = describeWeek(shared(plan), TODAY, data);
		expect(text).toContain("- Candles, extra · 1 of 1 to buy");
		expect(text).not.toContain("for no day");
	});
});

describe("the grocery list, for an AI app", () => {
	const milk = { kind: "catalog", key: "milk", amount: 1, unit: "l" } as const;
	const plan = addExtra(addMeal(addMeal(EMPTY_PLAN, d(0), "dal"), d(3), "dal", 8), milk);

	it("is added up, by aisle, with what is done last", () => {
		expect(describeGroceries(shared(plan, { salt: {} }), "all", TODAY, data).text).toBe(
			[
				"Today is Sun 25 Oct 2026 (2026-10-25).\n2 of 3 left to buy · Today – Wed 28 · 2 meals",
				"Produce\n- Onion 450 g · Daal à la crème",
				"Dairy & Eggs\n- Milk 1 l",
				"Bought or at home already: Salt to taste (optional)",
			].join("\n\n"),
		);
	});

	it("covers the days asked for, and always what is for no day", () => {
		const { text } = describeGroceries(shared(plan), { days: 1 }, TODAY, data);
		expect(text).toContain("3 of 3 left to buy · Today · 1 meal");
		expect(text).toContain("- Onion 150 g");
		expect(text).toContain("- Milk 1 l");
		expect(describeGroceries(shared(EMPTY_PLAN), "all", TODAY, data).text).toContain("0 of 0");
	});

	it("says what is left of a line when what the days need was bought", () => {
		const more = addExtra(plan, { kind: "catalog", key: "onion", amount: 2 });
		const ticks = { onion: { total: 450 } };
		expect(describeGroceries(shared(more, ticks), "all", TODAY, data).text).toContain(
			"- Onion 750 g · Daal à la crème, extra · what the days need is bought, still to buy: Onion 300 g",
		);
	});
});

describe("finding recipes, for an AI app", () => {
	const dates = {
		cooked: new Map([["dal", "2026-09-30"]]),
		planned: addMeal(addMeal(EMPTY_PLAN, d(-3), "fish_pie"), d(2), "dal"),
		today: TODAY,
	};
	const ids = (search: Parameters<typeof searchRecipes>[0]) =>
		[...searchRecipes(search, dates, data).text.matchAll(/ id (\S+)/g)].map(([, id]) => id);

	it("lists each with what helps to choose", () => {
		expect(searchRecipes({ ingredients: ["onions"], tags: ["quick"] }, dates, data).text).toBe(
			"1 of 2 recipes:\n- Daal à la crème · 20 min · Indian · serves 4 · vegetarian · quick · has Onion · last cooked Wed 30 Sep 2026 · planned Tue 27 · id dal",
		);
		expect(searchRecipes({ words: "pie" }, dates, data).text).toContain(
			"last cooked: no record · not planned",
		);
	});

	it("needs everything to fit, and nothing gives them all", () => {
		expect(ids({})).toEqual(["dal", "fish_pie"]);
		expect(ids({ words: "creme DAAL" })).toEqual(["dal"]);
		expect(ids({ words: "creamy" })).toEqual(["fish_pie"]);
		expect(ids({ max_minutes: 20 })).toEqual(["dal"]);
		expect(ids({ vegetarian: false })).toEqual(["fish_pie"]);
		expect(ids({ cuisine: "Indian", vegetarian: false })).toEqual([]);
		expect(ids({ ingredients: ["salmon", "spring onion"] })).toEqual(["fish_pie"]);
	});

	it("says when no ingredient has that name", () => {
		const { text } = searchRecipes({ ingredients: ["durian"] }, dates, data);
		expect(text).toBe('No ingredient is called "durian".\n0 of 2 recipes.');
	});

	it("knows ingredients by any whole word of their names", () => {
		const named = (text: string) => [...ingredientsNamed(data.dictionary, text)];
		expect(named("tomato")).toEqual(["chopped_tomatoes"]);
		expect(named("Onions")).toEqual(["onion", "scallion"]);
		expect(named("bread")).toEqual(["bread"]); // not breadcrumbs
	});
});

describe("one recipe, for an AI app", () => {
	const dates = { cooked: new Map(), planned: EMPTY_PLAN, today: TODAY };

	it("has its amounts for the servings asked for", () => {
		const { text } = showRecipe("dal", 8, dates, data);
		expect(text).toContain("serves 8 · 5 min prep + 15 min cook · Indian");
		expect(text).toContain(
			"Ingredients for 8 (written for 4):\n- Onion 2 (sliced)\n- Salt to taste (optional)",
		);
		expect(text).toContain("1. Cook.");
		expect(showRecipe("fish PIE", undefined, dates, data).text).toContain("Ingredients for 4:");
	});

	it("has the tools, and what a step says beside its text", () => {
		const steps = ["Mix.", { text: "Fry.", tools: ["pan"], time: { minutes: 5 }, until: "golden" }];
		const eggs = fixtureData([recipeFile("eggs", 2, [{ ingredient: "egg" }], { steps })]);
		expect(showRecipe("eggs", undefined, dates, eggs).text).toContain(
			"Have ready: pan\n\n1. Mix.\n2. Fry. (5 min · until golden)",
		);
	});

	it("suggests the ids that are close to one it doesn't know", () => {
		expect(showRecipe("salmon_pie", undefined, dates, data)).toMatchObject({ failed: true });
		expect(noSuchRecipe("fish_soup", data)).toContain("Close to it: fish_pie.");
		expect(noSuchRecipe("soup", data)).toContain("search_recipes");
	});
});

describe("what was cooked, for an AI app", () => {
	const meal = (n: number, recipe: string, more: Partial<CookedMeal> = {}): CookedMeal => ({
		id: `m${n}`,
		date: d(n),
		recipe,
		title: recipe,
		servings: 4,
		...more,
	});
	const meals = [
		meal(-40, "dal"),
		meal(-20, "old_soup", { title: "Old soup", changes: [{ kind: "skip", key: "salt" }] }),
		meal(-7, "dal", { servings: 2, changes: [{ kind: "skip", key: "onion" }] }),
		meal(-7, "fish_pie"),
		meal(-1, "dal"),
	];
	const say = (wish: object) => describeCooked(wish, meals, TODAY, data).text;

	it("is the last two weeks by day, with servings and changes, and how often", () => {
		const [head, ...rest] = say({}).split("\n\n");
		expect(head).toContain("3 meals cooked from Sun 11 Oct 2026");
		expect(head).toContain("The records start on Tue 15 Sep 2026");
		expect(rest).toEqual([
			"Sun 18 Oct 2026 (2026-10-18)\n- Daal à la crème, serves 2, changed (without Onion) · recipe dal\n- Fish pie, serves 4 · recipe fish_pie",
			"Sat 24 Oct 2026 (2026-10-24)\n- Daal à la crème, serves 4 · recipe dal",
			"How often: dal 2, fish_pie 1",
		]);
	});

	it("takes the days asked for, both included", () => {
		expect(say({ from: d(-7), to: d(-7) })).toContain("2 meals cooked");
		expect(say({ to: d(-20) })).toContain("2 meals cooked");
		expect(say({ from: d(-6), to: d(-2) })).toContain("Nothing recorded from");
	});

	it("goes all the way back for one recipe, also one that is gone", () => {
		expect(say({ recipe: "Daal a la creme" })).toContain("3 meals cooked");
		expect(say({ recipe: "old soup" })).toContain(
			"- Old soup, serves 4, changed · recipe old_soup",
		);
		expect(say({ recipe: "pizza" })).toContain("Nothing recorded");
	});

	it("lists only so many, but counts all; and says when there is none", () => {
		const many = Array.from({ length: 130 }, (_, i) => meal(i - 200, "dal"));
		const { text } = describeCooked({ recipe: "dal" }, many, TODAY, data);
		expect(text).toContain("130 meals cooked");
		expect(text).toContain("Only the last 100");
		expect(text.match(/^- /gm)).toHaveLength(100);
		expect(text).toContain("How often: dal 130");
		expect(describeCooked({}, [], TODAY, data).text).toContain("No meal is recorded yet");
	});
});
