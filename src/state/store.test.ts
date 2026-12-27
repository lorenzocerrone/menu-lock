import { describe, expect, it } from "vitest";
import { addDays } from "../lib/dates";
import { addMeal, bare, fixtureData, idAt, recipeFile, testId } from "../lib/fixtures";
import { allLines, DEFAULT_GROCERY } from "../lib/grocery";
import { EMPTY_PLAN } from "../lib/plan";
import { isTicked } from "../lib/ticks";
import { createAppStore, groceryList } from "./store";

const TODAY = "2026-10-25";
const d = (n: number) => addDays(TODAY, n);
const data = fixtureData([
	recipeFile("dal", 4, [{ ingredient: "onion", amount: 1 }, { ingredient: "salt" }]),
	recipeFile("tacos", 2, [{ ingredient: "onion", amount: 100, unit: "g" }]),
	recipeFile("lemonade", 2, [{ ingredient: "lemon", amount: 2 }]),
]);

const make = (plan = EMPTY_PLAN) =>
	createAppStore(data, TODAY, { plan, grocery: DEFAULT_GROCERY }, testId);
/** What is on a day, and the id of what is at a place. */
const on = (store: ReturnType<typeof make>, date: string) =>
	bare(store.getState().plan).dates[date];
const id = (store: ReturnType<typeof make>, date: string, index: number) =>
	idAt(store.getState().plan, date, index);
const line = (store: ReturnType<typeof make>, key: string) => {
	const found = allLines(groceryList(store.getState(), data)).find((l) => l.key === key);
	if (!found) throw new Error(`no line ${key}`);
	return found;
};
const ticked = (store: ReturnType<typeof make>, key: string) =>
	isTicked(store.getState().grocery.ticks, line(store, key));

describe("store", () => {
	it("adds a meal at the servings asked for, within bounds", () => {
		const store = make();
		const s = () => store.getState();
		s().addMeal(d(0), "dal", 2);
		s().addMeal(d(0), "dal", 4); // dal's own
		s().addMeal(d(0), "dal", 500);
		s().addMeal(d(0), "dal");
		expect(on(store, d(0))).toEqual([
			{ recipe: "dal", servings: 2 },
			{ recipe: "dal" },
			{ recipe: "dal", servings: 99 },
			{ recipe: "dal" },
		]);
	});

	it("opens a link: keeps the ticks for a newer version of the plan, clears them for an unrelated one", () => {
		const store = make(addMeal(EMPTY_PLAN, d(1), "dal"));
		const s = () => store.getState();
		s().toggleTick(line(store, "salt"));
		s().loadPlan(addMeal(addMeal(EMPTY_PLAN, d(1), "dal"), d(2), "tacos", 2));
		expect(ticked(store, "salt")).toBe(true);
		s().loadPlan(addMeal(EMPTY_PLAN, d(1), "tacos", 2));
		expect(s().grocery.ticks).toEqual({});
	});

	it("stores spelled-out servings equal to the recipe's own as absent, from a link or at start", () => {
		const store = make(addMeal(EMPTY_PLAN, d(1), "dal", 4));
		expect(on(store, d(1))).toEqual([{ recipe: "dal" }]);
		store.getState().loadPlan(addMeal(EMPTY_PLAN, d(1), "tacos", 2));
		expect(on(store, d(1))).toEqual([{ recipe: "tacos" }]);
	});

	it("drops past days when it starts and when the date changes", () => {
		const store = make(addMeal(addMeal(EMPTY_PLAN, d(-1), "dal"), d(1), "tacos"));
		expect(Object.keys(store.getState().plan.dates)).toEqual([d(1)]);
		store.getState().setToday(d(2));
		expect(store.getState().today).toBe(d(2));
		expect(store.getState().plan.dates).toEqual({});
	});

	it("edits the plan", () => {
		const store = make();
		const s = () => store.getState();
		s().addMeal(d(0), "dal");
		s().addMeal(d(0), "tacos");
		s().moveMeal(id(store, d(0), 1), d(0), 0);
		expect(on(store, d(0))).toEqual([{ recipe: "tacos" }, { recipe: "dal" }]);
		const tacos = id(store, d(0), 0);
		s().moveMeal(tacos, d(2));
		expect(id(store, d(2), 0)).toBe(tacos);
		const before = s().plan;
		s().moveMeal("gone", d(2));
		expect(s().plan).toBe(before);
		s().setServings(id(store, d(0), 0), 6);
		expect(on(store, d(0))).toEqual([{ recipe: "dal", servings: 6 }]);
		s().setServings(id(store, d(0), 0), 4); // the recipe's own: stored as absent
		expect(on(store, d(0))).toEqual([{ recipe: "dal" }]);
		s().setServings(id(store, d(0), 0), 0); // never below 1
		expect(on(store, d(0))).toEqual([{ recipe: "dal", servings: 1 }]);
		s().removeMeal(id(store, d(2), 0));
		expect(Object.keys(s().plan.dates)).toEqual([d(0)]);
		s().addExtra({ kind: "custom", name: "Soap", quantity: null });
		s().removeExtra(s().plan.extras[0]?.id ?? "");
		expect(s().plan.extras).toEqual([]);
		s().loadPlan(addMeal(EMPTY_PLAN, d(-3), "dal"));
		expect(s().plan.dates).toEqual({});
	});

	it("brings a line back when the plan needs more than was bought, not when it needs less", () => {
		const store = make(addMeal(EMPTY_PLAN, d(0), "dal"));
		const s = () => store.getState();
		s().toggleTick(line(store, "onion"));
		s().toggleTick(line(store, "salt"));
		expect(ticked(store, "onion")).toBe(true);

		s().addMeal(d(1), "tacos"); // more onion
		expect(ticked(store, "onion")).toBe(false);
		expect(ticked(store, "salt")).toBe(true);

		s().toggleTick(line(store, "onion"));
		s().removeMeal(id(store, d(1), 0)); // less onion: still bought
		expect(ticked(store, "onion")).toBe(true);
		s().toggleTick(line(store, "onion"));
		expect(ticked(store, "onion")).toBe(false);
	});

	it("keeps ticks whatever days the list covers", () => {
		const store = make(addMeal(addMeal(EMPTY_PLAN, d(0), "dal"), d(5), "lemonade"));
		const s = () => store.getState();
		s().toggleTick(line(store, "lemon"));
		s().setRange({ days: 1 }); // the lemons are not on today's list
		expect(allLines(groceryList(s(), data)).map((l) => l.key)).toEqual(["onion", "salt"]);
		s().addMeal(d(0), "dal"); // the plan changes meanwhile
		s().setRange("all");
		expect(ticked(store, "lemon")).toBe(true);
	});

	it("ticks what is shown: today's onion bought is not the week's", () => {
		const store = make(addMeal(addMeal(EMPTY_PLAN, d(0), "dal"), d(5), "tacos"));
		const s = () => store.getState();
		s().setRange({ days: 1 });
		s().toggleTick(line(store, "onion")); // 150 g
		s().setRange("all"); // 250 g
		expect(ticked(store, "onion")).toBe(false);
		s().setRange({ days: 1 });
		expect(ticked(store, "onion")).toBe(true); // today's still is
		s().setRange("all");
		s().toggleTick(line(store, "onion"));
		s().setRange({ days: 1 });
		expect(ticked(store, "onion")).toBe(true);
	});

	it("forgets a tick once nothing from today on needs it", () => {
		const store = make(addMeal(addMeal(EMPTY_PLAN, d(0), "dal"), d(5), "lemonade"));
		const s = () => store.getState();
		for (const key of ["onion", "salt", "lemon"]) s().toggleTick(line(store, key));
		s().setToday(d(1)); // dal's day has passed
		expect(Object.keys(s().grocery.ticks)).toEqual(["lemon"]);
		s().removeMeal(id(store, d(5), 0));
		expect(s().grocery.ticks).toEqual({});
	});

	it("clears meals or everything, and the ticks either way", () => {
		const store = make(addMeal(EMPTY_PLAN, d(0), "dal"));
		const s = () => store.getState();
		s().addExtra({ kind: "custom", name: "Soap", quantity: null });
		s().toggleTick(line(store, "custom:soap"));
		s().clearPlan("meals");
		expect(bare(s().plan)).toEqual({
			dates: {},
			extras: [{ kind: "custom", name: "Soap", quantity: null }],
		});
		expect(s().grocery.ticks).toEqual({});
		s().clearPlan("everything");
		expect(s().plan).toEqual(EMPTY_PLAN);
	});

	it("plans ingredients without a recipe, and changes a meal's ingredients", () => {
		const store = make();
		const s = () => store.getState();
		const pizza = { kind: "custom", name: "Frozen pizza", quantity: null } as const;
		s().addItem(d(0), pizza, true);
		expect(allLines(groceryList(s(), data)).map((l) => l.key)).toEqual(["custom:frozen pizza"]);
		s().setItem(id(store, d(0), 0), { buy: false });
		expect(allLines(groceryList(s(), data))).toEqual([]);
		s().setServings(id(store, d(0), 0), 3); // not a recipe: nothing happens
		expect(on(store, d(0))).toEqual([{ item: pizza }]);
		s().setItem(id(store, d(0), 0), { item: { ...pizza, quantity: "2 boxes" } });
		expect(on(store, d(0))).toEqual([{ item: { ...pizza, quantity: "2 boxes" } }]);
		s().setItem(id(store, d(0), 0), { item: pizza });

		s().addMeal(d(0), "dal");
		s().toggleTick(line(store, "onion"));
		s().changeMeal(id(store, d(0), 1), { kind: "set", key: "onion", amount: 3 });
		expect(line(store, "onion").amount).toBe(450);
		expect(ticked(store, "onion")).toBe(false); // it needs more now
		s().changeMeal(id(store, d(0), 1), { kind: "skip", key: "onion" }); // replaces the change to onion
		expect(on(store, d(0))?.[1]).toEqual({
			recipe: "dal",
			changes: [{ kind: "skip", key: "onion" }],
		});
		expect(allLines(groceryList(s(), data)).map((l) => l.key)).toEqual(["salt"]);
		s().resetChange(id(store, d(0), 1), "onion");
		expect(on(store, d(0))?.[1]).toEqual({ recipe: "dal" });
		s().changeMeal(id(store, d(0), 0), { kind: "skip", key: "onion" }); // an ingredient has no recipe to change
		expect(on(store, d(0))?.[0]).toEqual({ item: pizza });
	});
});
