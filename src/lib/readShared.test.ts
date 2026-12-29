import { describe, expect, it } from "vitest";
import { purchaseSchema } from "./edits";
import { fixtureData, recipeFile } from "./fixtures";
import { cookedSchema } from "./history";
import { readRows, readShared } from "./readShared";

const data = fixtureData([recipeFile("dal", 4, [{ ingredient: "onion", amount: 1 }])]);
const title = data.recipeById.get("dal")?.title;
const DAY = "2026-12-31"; // a Thursday
const meal = { id: "m", recipe: "dal" };
const milk = { id: "x", item: { kind: "catalog", key: "milk", amount: 1, unit: "l" } };
const bought = {
	id: "p",
	date: DAY,
	key: "milk",
	name: "Milk",
	unit: "ml",
	quantities: { total: 1000 },
};
const state = (over: object = {}, plan: object = {}) => ({
	plan: { dates: { [DAY]: [meal] }, extras: [milk], ...plan },
	ticks: { onion: { total: 150 } },
	purchases: [bought],
	...over,
});
const read = (value: unknown) => readShared(JSON.stringify(value), data);
const onDay = (...meals: unknown[]) => read(state({}, { dates: { [DAY]: meals } }));

describe("readShared", () => {
	it("gives back what is stored exactly, also what a newer app wrote beside it", () => {
		const full = state(
			{},
			{
				dates: {
					[DAY]: [
						{ ...meal, servings: 2, changes: [{ kind: "skip", key: "onion" }], note: "new" },
						{ id: "pizza", item: { kind: "custom", name: "Pizza", quantity: null }, buy: true },
						{ id: "gone", recipe: "a_recipe_nobody_knows" },
					],
				},
			},
		);
		expect(read(full)).toEqual({ shared: full, missing: [] });
		expect(read({ plan: { dates: {}, extras: [] }, ticks: {} })).toEqual({
			shared: { plan: { dates: {}, extras: [] }, ticks: {}, purchases: [] },
			missing: [],
		});
	});

	it("leaves out a meal that can't be read, and names it", () => {
		const odd = { id: "p", item: { kind: "hologram", name: "Pizza" } };
		expect(onDay(meal, { ...meal, id: 7 }, { recipe: 3 }, null, odd)).toEqual({
			shared: state(),
			missing: [
				`${title} on Thu 31 Dec`,
				"a meal on Thu 31 Dec",
				"something on Thu 31 Dec",
				"Pizza on Thu 31 Dec",
			],
		});
	});

	it("keeps as much of a meal as can be read", () => {
		const skip = { kind: "skip", key: "onion" };
		const result = onDay({ ...meal, servings: -1, changes: [skip, { kind: "explode" }] });
		expect(result?.shared.plan.dates[DAY]).toEqual([{ ...meal, changes: [skip] }]);
		expect(result?.missing).toEqual([
			`the servings of ${title} on Thu 31 Dec`,
			`changes to the ingredients of ${title} on Thu 31 Dec`,
		]);
		const none = onDay({ ...meal, servings: 2, changes: "none" });
		expect(none?.shared.plan.dates[DAY]).toEqual([{ ...meal, servings: 2 }]);
	});

	it("leaves out a day, an extra, a tick or a purchase, and keeps the others", () => {
		const { shared, missing } =
			read(
				state(
					{
						ticks: { onion: { total: 150 }, milk: { total: "a lot" }, "custom:glue": 1 },
						purchases: [bought, { ...bought, date: "yesterday" }],
					},
					{
						dates: { [DAY]: [meal], "2026-13-45": [meal], "2026-12-30": "soup" },
						extras: [milk, { ...milk, item: { ...milk.item, amount: -1 } }, 5],
					},
				),
			) ?? {};
		expect(shared).toEqual(state());
		expect(missing).toEqual([
			"a day of the plan",
			"everything on Wed 30 Dec",
			"Milk on the grocery list",
			"something on the grocery list",
			"that Milk was ticked off",
			"that glue was ticked off",
			"that Milk was bought",
		]);
	});

	it("keeps the plan when a whole other part is damaged", () => {
		const result = read(state({ ticks: null, purchases: "none" }, { extras: null }));
		expect(result?.shared).toEqual(state({ ticks: {}, purchases: [] }, { extras: [] }));
		expect(result?.missing).toHaveLength(3);
	});

	it("doesn't take what can't be read as a whole for an empty plan", () => {
		for (const json of ["", "{ broken", "null", "[]", '{"ticks":{}}', '{"plan":{"extras":[]}}'])
			expect(readShared(json, data)).toBeNull();
		expect(read(state({}, { dates: [] }))).toBeNull();
		// Something was there, and none of it can be read.
		expect(read(state({}, { dates: { [DAY]: [{ id: "m" }] }, extras: [] }))).toBeNull();
		// Nothing was there; only a tick is damaged.
		expect(read(state({ ticks: { milk: 1 } }, { dates: {}, extras: [] }))).not.toBeNull();
	});
});

describe("readRows", () => {
	it("skips the rows that can't be read", () => {
		const cooked = { id: "m", date: DAY, recipe: "dal", title: "Dal", servings: null };
		const rows = [cooked, { ...cooked, date: 5 }].map((row) => ({ json: JSON.stringify(row) }));
		expect(readRows([...rows, { json: "{ broken" }], cookedSchema)).toEqual({
			read: [cooked],
			unreadable: 2,
		});
		expect(readRows([{ json: JSON.stringify(bought) }], purchaseSchema).unreadable).toBe(0);
	});
});
