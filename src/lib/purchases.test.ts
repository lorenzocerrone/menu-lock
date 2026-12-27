import { describe, expect, it } from "vitest";
import { applyEdit, type Edit, type Shared } from "./edits";
import { addExtra, addItem, addMeal, fixtureData, recipeFile } from "./fixtures";
import { aggregate, allLines } from "./grocery";
import { EMPTY_PLAN, type Plan } from "./plan";
import { bringBack, clearLine, type Purchase } from "./purchases";
import { isTicked, type Ticks } from "./ticks";

const TODAY = "2026-10-25";
const FRI = "2026-10-30";
const data = fixtureData([
	recipeFile("pie", 1, [{ ingredient: "milk", amount: 200, unit: "ml" }]),
	recipeFile("soup", 1, [{ ingredient: "milk", amount: 500, unit: "ml" }]),
]);
const litre = { kind: "catalog", key: "milk", amount: 1, unit: "l" } as const;

const shown = (plan: Plan, to = FRI) =>
	allLines(aggregate(plan, TODAY, to, data)).find((l) => l.key === "milk");
/** Tap the milk line, bought or not: the edits, and the state after them and after undoing them. */
function clear(plan: Plan, { ticks = {} as Ticks, to = FRI, bought = true } = {}) {
	const line = shown(plan, to);
	if (!line) throw new Error("no milk");
	const purchase = bought ? { id: "p", date: TODAY } : null;
	const { edits, undo, removed } = clearLine({ plan, ticks }, line, TODAY, to, data, purchase);
	const before: Shared = { plan, ticks, purchases: [] };
	const after = edits.reduce(applyEdit, before);
	return { before, after, undone: undo.reduce(applyEdit, after), removed };
}

describe("clearing a line", () => {
	it("with a recipe and an extra: the extra leaves, the recipe's part stays struck through", () => {
		const plan = addExtra(addMeal(EMPTY_PLAN, FRI, "pie"), litre);
		const { before, after, undone, removed } = clear(plan);
		expect(removed).toHaveLength(1);
		const left = shown(after.plan);
		expect(left).toMatchObject({ amount: 200, sources: ["PIE"], extra: false });
		expect(left && isTicked(after.ticks, left)).toBe(true);
		expect(after.purchases).toEqual([
			{
				id: "p",
				date: TODAY,
				key: "milk",
				name: "Milk",
				unit: "ml",
				quantities: { total: 1200 },
				planned: true,
				extra: true,
			},
		]);
		expect(undone).toEqual(before);
	});

	it("with an extra on a day: it stays, struck through, until its day has passed", () => {
		const plan = addItem(EMPTY_PLAN, FRI, litre, true);
		const { after, removed } = clear(plan);
		expect(removed).toEqual([]);
		expect(after.plan).toBe(plan);
		expect(after.ticks).toEqual({ milk: { total: 1000 } });
		expect(after.purchases).toMatchObject([{ planned: true, extra: true }]);
	});

	it("records only what is new when more is needed than was bought", () => {
		const plan = addMeal(addMeal(EMPTY_PLAN, TODAY, "pie"), FRI, "soup");
		const ticks = { milk: { total: 200 } };
		const { before, after, undone } = clear(plan, { ticks });
		expect(after.ticks).toEqual({ milk: { total: 700 } });
		expect(after.purchases[0]?.quantities).toEqual({ total: 500 });
		expect(undone).toEqual(before);
	});

	it("records the whole extra, whatever was bought for the days", () => {
		const plan = addExtra(addMeal(EMPTY_PLAN, FRI, "soup"), litre);
		const ticks = { milk: { total: 500 } };
		for (const to of [TODAY, FRI]) {
			const { after } = clear(plan, { ticks, to });
			expect(after.purchases[0]).toMatchObject({ quantities: { total: 1000 }, extra: true });
			expect(after.purchases[0]).not.toHaveProperty("planned");
			expect(after.ticks).toEqual(ticks);
		}
	});

	it("that is at home already records nothing", () => {
		const { after } = clear(addExtra(addMeal(EMPTY_PLAN, FRI, "pie"), litre), { bought: false });
		expect(after.purchases).toEqual([]);
		expect(after.ticks).toEqual({ milk: { total: 200 } });
		expect(after.plan.extras).toEqual([]);
	});

	it("takes away an extra typed by another name for the same thing", () => {
		const plan = addExtra(EMPTY_PLAN, { kind: "custom", name: "milk", quantity: "2 bottles" });
		const { after } = clear(plan);
		expect(after.plan.extras).toEqual([]);
		expect(after.purchases[0]?.quantities).toEqual({ '"2 bottles"': 1 });
	});
});

it("bringing a line back forgets what was bought for it today, and nothing else", () => {
	const milk: Purchase = {
		id: "a",
		date: TODAY,
		key: "milk",
		name: "Milk",
		unit: "ml",
		quantities: {},
		planned: true,
	};
	const { planned: _, ...extra } = { ...milk, id: "extra" };
	const all = [
		milk,
		extra,
		{ ...milk, id: "b", key: "egg" },
		{ ...milk, id: "c", date: "2026-10-24" },
	];
	const untick: Edit = { do: "untick", key: "milk" };
	expect(bringBack(all, "milk", TODAY)).toEqual([untick, { do: "unbuy", ids: ["a"] }]);
	expect(bringBack([], "milk", TODAY)).toEqual([untick]);
});
