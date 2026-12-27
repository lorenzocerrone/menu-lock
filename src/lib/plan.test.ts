import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import {
	addExtra,
	addItem,
	addMeal,
	clearMeals,
	day,
	dropBefore,
	EMPTY_PLAN,
	entries,
	entriesIn,
	findMeal,
	isEmpty,
	isItem,
	isRelated,
	lastDate,
	type MealEntry,
	mealCount,
	moveMeal,
	type Plan,
	removeExtra,
	removeMeal,
	setChanges,
	setItem,
	setServings,
	withOwnServings,
} from "./plan";

/** A Sunday. */
const TODAY = "2026-10-25";
const d = (n: number) => addDays(TODAY, n);
/** What is on a day, by recipe or name. */
const names = (meals: readonly MealEntry[]) =>
	meals.map((m) => (isItem(m) ? (m.item.kind === "custom" ? m.item.name : m.item.key) : m.recipe));

const pizza = { kind: "custom", name: "Leftover pizza", quantity: null } as const;
const milk = { kind: "catalog", key: "milk", amount: 1, unit: "l" } as const;

/** Two dals and a soup today, tacos in two days; the ids are what each is called here. */
function sample(): Plan {
	let plan = addMeal(EMPTY_PLAN, d(0), "dal1", "dal");
	plan = addMeal(plan, d(0), "soup1", "soup");
	plan = addMeal(plan, d(0), "dal2", "dal", 6);
	return addMeal(plan, d(2), "tacos1", "tacos");
}
const idsOn = (plan: Plan, date: string) => day(plan, date).map((meal) => meal.id);

describe("plan", () => {
	it("adds, removes, and reads ranges", () => {
		let plan: Plan = EMPTY_PLAN;
		expect(isEmpty(plan)).toBe(true);
		expect(lastDate(plan)).toBeNull();

		plan = addMeal(plan, d(2), "a", "dal");
		plan = addMeal(plan, d(0), "b", "soup");
		plan = addMeal(plan, d(9), "c", "tacos");
		expect(isEmpty(plan)).toBe(false);
		expect(names(entries(plan))).toEqual(["soup", "dal", "tacos"]); // date order
		expect(mealCount(plan)).toBe(3);
		expect(lastDate(plan)).toBe(d(9));

		expect(names(entriesIn(plan, d(0), d(2)))).toEqual(["soup", "dal"]);
		expect(entriesIn(plan, d(3), d(8))).toEqual([]);
		expect(entriesIn(plan, d(2), d(0))).toEqual([]); // reversed

		plan = removeMeal(plan, "a");
		expect(d(2) in plan.dates).toBe(false); // empty day dropped

		plan = dropBefore(plan, d(1));
		expect(mealCount(plan)).toBe(1);
		expect(lastDate(plan)).toBe(d(9));
		expect(dropBefore(plan, d(1))).toBe(plan);

		expect(isEmpty(addExtra(EMPTY_PLAN, "e", milk))).toBe(false);
	});

	it("finds a meal wherever it is", () => {
		const plan = sample();
		expect(findMeal(plan, "dal2")).toEqual({
			date: d(0),
			index: 2,
			meal: { id: "dal2", recipe: "dal", servings: 6 },
		});
		expect(findMeal(plan, "tacos1")).toMatchObject({ date: d(2), index: 0 });
		expect(findMeal(plan, "gone")).toBeNull();
		expect(findMeal(EMPTY_PLAN, "dal1")).toBeNull();
	});

	it("changes the meal it was asked to, whatever happened around it", () => {
		// On another phone, the meals before it were removed and it moved to another day.
		let plan = removeMeal(removeMeal(sample(), "dal1"), "soup1");
		plan = moveMeal(plan, "dal2", d(2), 0);
		plan = setServings(plan, "dal2", 3);
		expect(day(plan, d(2))).toEqual([
			{ id: "dal2", recipe: "dal", servings: 3 },
			{ id: "tacos1", recipe: "tacos" },
		]);
		expect(idsOn(removeMeal(plan, "dal2"), d(2))).toEqual(["tacos1"]);
	});

	it("does nothing for a meal or an extra that is gone, so a change can arrive late or twice", () => {
		const plan = addExtra(sample(), "milk1", milk);
		expect(removeMeal(plan, "gone")).toBe(plan);
		expect(moveMeal(plan, "gone", d(1))).toBe(plan);
		expect(setServings(plan, "gone", 6)).toBe(plan);
		expect(setItem(plan, "gone", { buy: true })).toBe(plan);
		expect(setChanges(plan, "gone", [{ kind: "skip", key: "salt" }])).toBe(plan);
		expect(removeExtra(plan, "gone")).toBe(plan);
		const once = moveMeal(plan, "soup1", d(1));
		expect(moveMeal(once, "soup1", d(1))).toBe(once);
	});

	it("stores servings equal to the recipe's own as absent", () => {
		let plan = addMeal(EMPTY_PLAN, d(0), "a", "dal");
		plan = setServings(plan, "a", 6, 4);
		expect(day(plan, d(0))[0]).toEqual({ id: "a", recipe: "dal", servings: 6 });
		plan = setServings(plan, "a", 4, 4);
		expect(day(plan, d(0))[0]).toEqual({ id: "a", recipe: "dal" });
		plan = setServings(plan, "a", 3);
		plan = setServings(plan, "a", undefined);
		expect(day(plan, d(0))[0]).toEqual({ id: "a", recipe: "dal" });
		expect(setServings(plan, "a", undefined)).toBe(plan);
	});

	it("adds a meal with the servings it was given, or the recipe's own", () => {
		let plan = addMeal(EMPTY_PLAN, d(0), "a", "dal", 5, 4);
		plan = addMeal(plan, d(0), "b", "dal", 4, 4);
		plan = addMeal(plan, d(0), "c", "soup");
		expect(day(plan, d(0))).toEqual([
			{ id: "a", recipe: "dal", servings: 5 },
			{ id: "b", recipe: "dal" },
			{ id: "c", recipe: "soup" },
		]);
	});

	it("stores spelled-out servings equal to the recipe's own as absent", () => {
		const own = (recipe: string) => (recipe === "dal" ? 4 : undefined);
		let plan = addMeal(EMPTY_PLAN, d(0), "a", "dal", 4); // spelled out, as in a hand-written link
		plan = addMeal(plan, d(0), "b", "dal", 6, 4);
		plan = addMeal(plan, d(1), "c", "unknown", 4);
		expect(withOwnServings(plan, own).dates).toEqual({
			[d(0)]: [
				{ id: "a", recipe: "dal" },
				{ id: "b", recipe: "dal", servings: 6 },
			],
			[d(1)]: [{ id: "c", recipe: "unknown", servings: 4 }],
		});
		const clean = addMeal(EMPTY_PLAN, d(0), "a", "dal", 6, 4);
		expect(withOwnServings(clean, own)).toBe(clean);
	});

	it("tells whether two plans are related: a recipe in common", () => {
		const a = addMeal(addMeal(EMPTY_PLAN, d(0), "a", "dal"), d(1), "b", "soup");
		expect(isRelated(a, addMeal(EMPTY_PLAN, d(3), "c", "soup"))).toBe(true);
		expect(isRelated(a, addMeal(EMPTY_PLAN, d(0), "a", "tacos"))).toBe(false);
		expect(isRelated(a, EMPTY_PLAN)).toBe(false);
	});

	it("goes by the extras when a plan has no recipes", () => {
		const bags = { kind: "custom", name: "Bin bags", quantity: null } as const;
		const list = addExtra(addExtra(EMPTY_PLAN, "a", milk), "b", bags);
		expect(isRelated(list, list)).toBe(true);
		expect(isRelated(list, addExtra(EMPTY_PLAN, "c", { ...bags, name: "bin bags " }))).toBe(true);
		expect(isRelated(list, addItem(EMPTY_PLAN, d(0), "c", milk, true))).toBe(true);
		expect(isRelated(list, addExtra(EMPTY_PLAN, "c", { ...bags, name: "Soap" }))).toBe(false);
		// A recipe was added to the list since.
		expect(isRelated(list, addMeal(list, d(0), "c", "dal"))).toBe(true);
		// Both have recipes, none in common: the shared milk says nothing.
		expect(isRelated(addMeal(list, d(0), "c", "dal"), addMeal(list, d(0), "c", "tacos"))).toBe(
			false,
		);
	});

	it("moves a meal to the end of another day, whole, dropping an emptied day", () => {
		const plan = moveMeal(setServings(sample(), "tacos1", 6), "tacos1", d(0));
		expect(d(2) in plan.dates).toBe(false);
		expect(day(plan, d(0))[3]).toEqual({ id: "tacos1", recipe: "tacos", servings: 6 });
	});

	it("moves a meal to a position in another day (drag and drop)", () => {
		const to = (index: number) => idsOn(moveMeal(sample(), "tacos1", d(0), index), d(0));
		expect(to(0)).toEqual(["tacos1", "dal1", "soup1", "dal2"]);
		expect(to(1)).toEqual(["dal1", "tacos1", "soup1", "dal2"]);
		expect(to(99)).toEqual(["dal1", "soup1", "dal2", "tacos1"]); // clamped
		expect(idsOn(moveMeal(sample(), "soup1", d(5), 0), d(5))).toEqual(["soup1"]);
	});

	it("reorders within a day: the position is the one it ends up in", () => {
		const plan = sample();
		const to = (id: string, index?: number) => idsOn(moveMeal(plan, id, d(0), index), d(0));
		expect(to("dal1", 1)).toEqual(["soup1", "dal1", "dal2"]);
		expect(to("dal2", 0)).toEqual(["dal2", "dal1", "soup1"]);
		expect(to("dal1", 2)).toEqual(["soup1", "dal2", "dal1"]);
		expect(to("dal1")).toEqual(["soup1", "dal2", "dal1"]); // no position: the end
		// Already there.
		expect(moveMeal(plan, "soup1", d(0), 1)).toBe(plan);
		expect(moveMeal(plan, "dal1", d(0), -1)).toBe(plan);
		expect(moveMeal(plan, "dal2", d(0), 9)).toBe(plan);
		expect(moveMeal(plan, "tacos1", d(2))).toBe(plan);
	});

	it("clears meals but keeps extras, and removes one of two that look the same", () => {
		let plan = addExtra(addExtra(sample(), "milk1", milk), "milk2", milk);
		plan = clearMeals(plan);
		expect(mealCount(plan)).toBe(0);
		expect(isEmpty(plan)).toBe(false);
		plan = removeExtra(plan, "milk1");
		expect(plan.extras).toEqual([{ id: "milk2", item: milk }]);
		expect(isEmpty(removeExtra(plan, "milk2"))).toBe(true);
	});

	it("never mutates its input", () => {
		const plan = addExtra(sample(), "milk1", milk);
		const frozen = JSON.stringify(plan);
		addMeal(plan, d(0), "new", "soup");
		removeMeal(plan, "dal1");
		setServings(plan, "dal1", 3);
		setChanges(plan, "dal1", [{ kind: "skip", key: "salt" }]);
		moveMeal(plan, "dal1", d(0), 2);
		moveMeal(plan, "dal1", d(2), 0);
		addExtra(plan, "new", milk);
		removeExtra(plan, "milk1");
		expect(JSON.stringify(plan)).toBe(frozen);
		expect(JSON.stringify(EMPTY_PLAN)).toBe('{"dates":{},"extras":[]}');
	});

	it("holds ingredients without a recipe, from the list or typed, to buy or not", () => {
		const salmon = { kind: "catalog", key: "salmon", amount: 2, unit: "fillets" } as const;
		const more = { ...salmon, amount: 3 };
		let plan = addItem(EMPTY_PLAN, d(0), "p", pizza, false);
		plan = addItem(plan, d(0), "s", salmon, true);
		expect(addItem(plan, d(0), "x", { ...pizza, name: "  " }, true)).toBe(plan);
		expect(day(plan, d(0))).toEqual([
			{ id: "p", item: pizza },
			{ id: "s", item: salmon, buy: true },
		]);
		expect(mealCount(plan)).toBe(2);

		// Whether it is on the grocery list, and how much of it.
		plan = setItem(plan, "p", { buy: true });
		plan = setItem(plan, "s", { buy: false, item: more });
		expect(day(plan, d(0))).toEqual([
			{ id: "p", item: pizza, buy: true },
			{ id: "s", item: more },
		]);
		expect(setItem(plan, "p", { buy: true })).toBe(plan);
		expect(setItem(plan, "p", {})).toBe(plan);

		// They move like any meal; servings and changes don't apply to them.
		expect(setServings(plan, "p", 4)).toBe(plan);
		expect(setChanges(plan, "p", [{ kind: "skip", key: "salt" }])).toBe(plan);
		expect(day(moveMeal(plan, "p", d(2)), d(2))).toEqual([{ id: "p", item: pizza, buy: true }]);
		plan = addMeal(plan, d(0), "m", "dal");
		expect(setItem(plan, "m", { buy: true })).toBe(plan); // a recipe is not an ingredient
		expect(names(day(moveMeal(plan, "m", d(0), 0), d(0)))).toEqual([
			"dal",
			"Leftover pizza",
			"salmon",
		]);
	});

	it("keeps a meal's ingredient changes, through servings changes and moves too", () => {
		const changes = [{ kind: "swap", key: "scallion", for: "onion" } as const];
		let plan = setChanges(addMeal(EMPTY_PLAN, d(0), "a", "dal"), "a", changes);
		expect(day(plan, d(0))[0]).toEqual({ id: "a", recipe: "dal", changes });
		plan = moveMeal(setServings(plan, "a", 6, 4), "a", d(1));
		expect(day(plan, d(1))[0]).toEqual({ id: "a", recipe: "dal", servings: 6, changes });
		plan = setServings(plan, "a", 4, 4);
		expect(day(plan, d(1))[0]).toEqual({ id: "a", recipe: "dal", changes });
		plan = setChanges(plan, "a", []);
		expect(day(plan, d(1))[0]).toEqual({ id: "a", recipe: "dal" });
	});
});
