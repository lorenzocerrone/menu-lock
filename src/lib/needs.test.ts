import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { addExtra, addItem, addMeal, fixtureData, idAt, recipeFile } from "./fixtures";
import { aggregate, allLines } from "./grocery";
import { mealNeeds, toBuy } from "./needs";
import { EMPTY_PLAN, type Plan } from "./plan";
import { isTicked, NO_TICKS, quantitiesOf, type Ticks } from "./ticks";

const TODAY = "2026-10-25";
const d = (n: number) => addDays(TODAY, n);
const data = fixtureData([
	recipeFile("dal", 4, [{ ingredient: "onion", amount: 1 }, { ingredient: "salt" }]),
	recipeFile("tart", 4, [
		{ ingredient: "onion", amount: 3 },
		{ ingredient: "egg", amount: 2 },
	]),
]);
/** Dal today and in two days, a tart in five: 150, 300 and 750 g of onion by then. */
const week = [0, 2].reduce(
	(plan, n) => addMeal(plan, d(n), "dal"),
	addMeal(EMPTY_PLAN, d(5), "tart"),
);
const needsOn = (plan: Plan, ticks: Ticks, n: number, index = 0) =>
	mealNeeds(plan, ticks, TODAY, data).get(idAt(plan, d(n), index)) ?? [];
const missing = (plan: Plan, ticks: Ticks, n: number, index = 0) =>
	needsOn(plan, ticks, n, index).flatMap(({ own, bought }) => (bought ? [] : [own.key]));

describe("what a meal still needs", () => {
	it("is everything while nothing is bought, things to taste included", () => {
		expect(missing(week, NO_TICKS, 0)).toEqual(["onion", "salt"]);
		expect(toBuy(needsOn(week, NO_TICKS, 5))).toBe(2);
	});

	it("goes to the earliest meals first, though the list's line is open again", () => {
		const ticks = { onion: { total: 300 }, salt: {} };
		expect([0, 2, 5].map((n) => missing(week, ticks, n))).toEqual([[], [], ["onion", "egg"]]);
		const line = allLines(aggregate(week, TODAY, d(5), data)).find((l) => l.key === "onion");
		expect(line && isTicked(ticks, line)).toBe(false);
	});

	it("counts two meals on one day together", () => {
		const twice = addMeal(addMeal(EMPTY_PLAN, d(1), "dal"), d(1), "dal");
		const ticks = { onion: { total: 150 }, salt: {} };
		expect([0, 1].map((i) => missing(twice, ticks, 1, i))).toEqual([["onion"], ["onion"]]);
	});

	it("says what the meal alone asks for, and what a tick has to cover", () => {
		const [onion] = needsOn(week, NO_TICKS, 2);
		expect(onion?.own).toMatchObject({ key: "onion", amount: 150 });
		expect(onion && quantitiesOf(onion.upTo)).toEqual({ total: 300 });
	});

	it("leaves out the extras on no day: more eggs to buy is not about the tart", () => {
		const plan = addExtra(week, { kind: "catalog", key: "egg", amount: 6 });
		expect(missing(plan, { onion: { total: 750 }, egg: { total: 2 } }, 5)).toEqual([]);
	});

	it("is the extra itself for one on a day, and nothing when it is on the plan only", () => {
		const milk = { kind: "catalog", key: "milk", amount: 1, unit: "l" } as const;
		const plan = addItem(addItem(EMPTY_PLAN, d(1), milk, true), d(1), milk, false);
		expect(missing(plan, NO_TICKS, 1, 0)).toEqual(["milk"]);
		expect(needsOn(plan, NO_TICKS, 1, 1)).toEqual([]);
	});

	it("has nothing for a recipe it doesn't know, and skips days that have passed", () => {
		const plan = addMeal(addMeal(EMPTY_PLAN, d(-1), "dal"), d(0), "gone");
		expect([...mealNeeds(plan, NO_TICKS, TODAY, data).values()]).toEqual([[]]);
	});
});
