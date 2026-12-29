import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { applyEdit, editSchema, type Shared } from "./edits";
import {
	addExtra,
	addItem,
	addMeal,
	bare,
	fixtureData,
	idAt,
	recipeFile,
	testId,
} from "./fixtures";
import { EMPTY_PLAN, type Plan, setChanges } from "./plan";
import { MAX_DAYS_AHEAD, planChange, type Wanted } from "./planning";

const TODAY = "2026-10-25"; // a Sunday
const d = (n: number) => addDays(TODAY, n);
const data = fixtureData([
	recipeFile("dal", 4, [{ ingredient: "onion", amount: 1 }]),
	recipeFile("tart", 6, [{ ingredient: "egg", amount: 2 }]),
]);

/** What is on the plan after a tool was used, and what the tool said. */
function use(plan: Plan, wanted: Wanted) {
	const shared: Shared = { plan, ticks: {}, purchases: [] };
	const { edits, text, failed } = planChange(wanted, shared, TODAY, data, testId);
	for (const edit of edits) expect(editSchema.safeParse(edit).success).toBe(true);
	const after = edits.reduce(applyEdit, shared).plan;
	return { plan: after, dates: bare(after).dates, text, failed, edits: edits.length };
}
const add = (plan: Plan, ...meals: Extract<Wanted, { do: "add" }>["meals"]) =>
	use(plan, { do: "add", meals });

describe("adding meals for an AI app", () => {
	it("adds several, on a date, today or tomorrow", () => {
		const { dates, text } = add(
			EMPTY_PLAN,
			{ recipe: "dal", day: "today", servings: 2 },
			{ recipe: "tart", day: "Tomorrow", servings: 6 },
			{ recipe: "dal", day: d(3) },
		);
		expect(dates).toEqual({
			[d(0)]: [{ recipe: "dal", servings: 2 }],
			[d(1)]: [{ recipe: "tart" }], // its own servings, kept as in the app
			[d(3)]: [{ recipe: "dal" }],
		});
		expect(text).toMatch(/^Added: DAL, serves 2 · Sun 25 Oct 2026 \(2026-10-25\) · id test-\d+$/m);
	});

	it("does nothing when it is asked again, and says what is there", () => {
		const meals = [
			{ recipe: "dal", day: "today", servings: 2 },
			{ recipe: "tart", day: "today" },
		];
		const once = add(EMPTY_PLAN, ...meals);
		const twice = add(once.plan, ...meals);
		expect(twice).toMatchObject({ plan: once.plan, edits: 0, failed: undefined });
		expect(twice.text).toMatch(/^Not added, it is already there: DAL, serves 2 .* id test-/);
		// The rest of a call that was half done before, or that names one meal twice.
		const more = add(
			once.plan,
			...meals,
			{ recipe: "dal", day: d(1) },
			{ recipe: "dal", day: d(1) },
		);
		expect(more.dates[d(1)]).toEqual([{ recipe: "dal" }]);
	});

	it("adds none when one is wrong, and names every problem", () => {
		const { edits, failed, text } = add(
			EMPTY_PLAN,
			{ recipe: "dal", day: "today" },
			{ recipe: "dall", day: "Friday" },
			{ recipe: "dal", day: d(-1) },
			{ recipe: "dal", day: d(MAX_DAYS_AHEAD + 1) },
		);
		expect([edits, failed]).toEqual([0, true]);
		expect(text).toContain('No recipe has the id "dall"');
		expect(text).toContain('"Friday" is not a day: write it like 2026-10-25');
		expect(text).toContain("Sat 24 Oct 2026 (2026-10-24) has passed: today is Sun 25 Oct");
		expect(text).toContain("the last day possible is Sun 22 Nov 2026");
		expect(add(EMPTY_PLAN, { recipe: "dal", day: d(MAX_DAYS_AHEAD) }).edits).toBe(1);
	});
});

describe("changing a meal for an AI app", () => {
	const plan = addMeal(addMeal(EMPTY_PLAN, d(0), "dal"), d(1), "tart", 2);
	const dal = idAt(plan, d(0), 0);

	it("moves it, changes its servings, or both, and the same again does nothing", () => {
		const wanted: Wanted = { do: "update", meal: dal, day: "tomorrow", servings: 3 };
		const once = use(plan, wanted);
		expect(once.dates).toEqual({
			[d(1)]: [
				{ recipe: "tart", servings: 2 },
				{ recipe: "dal", servings: 3 },
			],
		});
		expect(once.text).toContain("(moved from Sun 25 Oct 2026 (2026-10-25), now serves 3)");
		expect(use(once.plan, wanted)).toMatchObject({ plan: once.plan, edits: 0, failed: undefined });
		expect(use(plan, { do: "update", meal: dal, day: "today" }).edits).toBe(0);
		const back = use(once.plan, { do: "update", meal: dal, servings: 4 });
		expect(back.dates[d(1)]?.[1]).toEqual({ recipe: "dal" });
	});

	it("doesn't put a recipe on a day that has it", () => {
		const twice = addMeal(plan, d(1), "dal");
		const { edits, failed, text } = use(twice, { do: "update", meal: dal, day: d(1), servings: 2 });
		expect([edits, failed]).toEqual([0, true]);
		expect(text).toContain("already on that day");
	});

	it("moves an extra, which has no servings", () => {
		const pizza = { kind: "custom", name: "Leftover pizza", quantity: null } as const;
		const extra = addItem(EMPTY_PLAN, d(0), pizza, false);
		const meal = idAt(extra, d(0), 0);
		expect(use(extra, { do: "update", meal, day: d(2) }).dates[d(2)]).toEqual([{ item: pizza }]);
		expect(use(extra, { do: "update", meal, servings: 2 })).toMatchObject({
			edits: 0,
			failed: true,
		});
	});

	it("says so when the meal is gone, or nothing new is asked for", () => {
		const past = addMeal(EMPTY_PLAN, d(-1), "dal");
		for (const wanted of [
			{ do: "update", meal: "gone", servings: 2 },
			{ do: "update", meal: idAt(past, d(-1), 0), day: "today" },
			{ do: "update", meal: dal },
			{ do: "update", meal: dal, day: "2027-02-30" },
		] satisfies Wanted[])
			expect(use(wanted.meal === dal ? plan : past, wanted)).toMatchObject({
				edits: 0,
				failed: true,
			});
	});

	it("removes one meal, once", () => {
		const once = use(plan, { do: "remove", meal: dal });
		expect(once.text).toContain("Removed: DAL, serves 4 · Sun 25 Oct 2026");
		expect(Object.keys(once.dates)).toEqual([d(1)]);
		const again = use(once.plan, { do: "remove", meal: dal });
		expect(again).toMatchObject({ plan: once.plan, edits: 0, failed: undefined });
		expect(again.text).toContain("Nothing to remove");
	});

	it("says which ingredient changes go with a meal it removes, and that they are lost", () => {
		const changed = setChanges(plan, dal, [{ kind: "swap", key: "onion", for: "egg", amount: 2 }]);
		const { text, dates } = use(changed, { do: "remove", meal: dal });
		expect(Object.keys(dates)).toEqual([d(1)]);
		expect(text).toContain("Removed: DAL, serves 4, changed (Egg 2 instead of Onion) · Sun 25 Oct");
		expect(text).toContain(
			"Its ingredient changes went with it: adding the recipe again doesn't bring them back by itself.",
		);
		expect(use(plan, { do: "remove", meal: dal }).text).not.toContain("changes");
	});
});

describe("the grocery list, changed by an AI app", () => {
	const put = (plan: Plan, ...items: Extract<Wanted, { do: "addGroceries" }>["items"]) =>
		use(plan, { do: "addGroceries", items });
	const off = (plan: Plan, name: string) => use(plan, { do: "removeGrocery", name });
	const items = (plan: Plan) => bare(plan).extras;

	it("adds items, known and unknown, and the same again changes nothing", () => {
		const wanted = [
			{ name: "Milk", quantity: "2l" },
			{ name: "onions" },
			{ name: "birthday candles", quantity: "1 pack" },
		];
		const once = put(EMPTY_PLAN, ...wanted);
		expect(items(once.plan)).toEqual([
			{ kind: "catalog", key: "milk", amount: 2, unit: "l" },
			{ kind: "catalog", key: "onion" },
			{ kind: "custom", name: "Birthday candles", quantity: "1 pack" },
		]);
		expect(once.text).toBe("Added: Milk 2 l\nAdded: Onion\nAdded: Birthday candles 1 pack");
		const twice = put(once.plan, ...wanted);
		expect(twice).toMatchObject({ plan: once.plan, edits: 0, failed: undefined });
		expect(twice.text).toMatch(/^Already on the list: Milk 2 l$/m);
	});

	it("sets the quantity of what is there, added up when it was there twice", () => {
		const half = { kind: "catalog", key: "milk", amount: 500, unit: "ml" } as const;
		const plan = addExtra(addExtra(EMPTY_PLAN, half), half);
		expect(put(plan, { name: "milk" }).edits).toBe(0);
		expect(put(plan, { name: "milk", quantity: "1 l" }).edits).toBe(0); // as much, written otherwise
		const { plan: after, text } = put(plan, { name: "milk", quantity: "2 l" });
		expect(items(after)).toEqual([{ kind: "catalog", key: "milk", amount: 2, unit: "l" }]);
		expect(text).toBe("Changed: Milk 2 l (was 1 l)");
	});

	it("says when the plan needs it too, and leaves that alone", () => {
		const plan = addMeal(EMPTY_PLAN, d(1), "dal");
		const added = put(plan, { name: "onion", quantity: "2" });
		expect(added.text).toBe("Added: Onion 300 g · the plan needs it too: Onion 150 g");
		const removed = off(added.plan, "onion");
		expect(removed.text).toBe("Removed: Onion 300 g · the plan needs it too: Onion 150 g");
		expect(removed.plan).toEqual(plan);
	});

	it("takes an item off, whoever wrote it how, and the same again does nothing", () => {
		const typed = { kind: "custom", name: "Candles", quantity: "2 packs" } as const;
		const plan = addExtra(addExtra(EMPTY_PLAN, typed), { kind: "catalog", key: "egg" });
		const once = off(plan, "candles");
		expect(once.text).toBe("Removed: Candles 2 packs");
		expect(items(once.plan)).toEqual([{ kind: "catalog", key: "egg" }]);
		expect(off(once.plan, "candles")).toMatchObject({ edits: 0, failed: undefined });
		expect(off(once.plan, "candles").text).toContain("For no day there is: Egg.");
		expect(off(plan, "eggs").edits).toBe(1);
	});

	it("doesn't remove what the plan needs, and says for which meals", () => {
		let plan = addMeal(addMeal(EMPTY_PLAN, d(-1), "dal"), d(1), "dal");
		plan = addItem(plan, d(2), { kind: "catalog", key: "onion", amount: 1 }, true);
		const { edits, failed, text } = off(plan, "onion");
		expect([edits, failed]).toEqual([0, true]);
		expect(text).toContain("- Onion 150 g for DAL, serves 4 · Mon 26 Oct 2026");
		expect(text).toContain("- Onion 150 g for Onion, extra, 1 · Tue 27 Oct 2026");
		expect(text).not.toContain("24 Oct");
	});
});
