import { describe, expect, it } from "vitest";
import { addDays } from "../lib/dates";
import type { Shared } from "../lib/edits";
import { addExtra, addMeal, bare, fixtureData, idAt, recipeFile, testId } from "../lib/fixtures";
import { allLines } from "../lib/grocery";
import { applyBatch, type ServerMessage, type WaitingBatch } from "../lib/household";
import { mealNeeds, toBuy } from "../lib/needs";
import { EMPTY_PLAN } from "../lib/plan";
import { NOTHING_STORED } from "../lib/stored";
import { isTicked, NO_TICKS } from "../lib/ticks";
import { createAppStore, groceryList } from "./store";

const TODAY = "2026-10-25";
const d = (n: number) => addDays(TODAY, n);
const data = fixtureData([
	recipeFile("dal", 4, [{ ingredient: "onion", amount: 1 }, { ingredient: "salt" }]),
	recipeFile("tacos", 2, [{ ingredient: "onion", amount: 100, unit: "g" }]),
	recipeFile("lemonade", 2, [{ ingredient: "lemon", amount: 2 }]),
]);

const make = (plan = EMPTY_PLAN) =>
	createAppStore(data, TODAY, { ...NOTHING_STORED, plan }, testId);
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
/** Tap a line, as in the shop: bought, or needed after all. */
const tap = (store: ReturnType<typeof make>, key: string) => {
	const { bringBack, clearLine } = store.getState();
	return ticked(store, key) ? bringBack(line(store, key)) : clearLine(line(store, key), "bought");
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

	it("shows no past days when it starts and when the date changes", () => {
		const store = make(addMeal(addMeal(EMPTY_PLAN, d(-1), "dal"), d(1), "tacos"));
		expect(Object.keys(store.getState().plan.dates)).toEqual([d(1)]);
		store.getState().setToday(d(2));
		expect(store.getState().today).toBe(d(2));
		expect(store.getState().plan.dates).toEqual({});
	});

	it("keeps a dinner that was moved without a connection and sent after midnight", () => {
		const store = make();
		const s = () => store.getState();
		s().addMeal(d(0), "dal");
		const shared = applyBatch(s().base, s().waiting[0] as WaitingBatch, d(0), data);
		s().receive({ type: "state", rev: 1, ...shared, done: s().waiting[0]?.id ?? "" });
		s().moveMeal(id(store, d(0), 0), d(3));
		s().setToday(d(1));
		expect(Object.keys(s().plan.dates)).toEqual([d(3)]);
		const later = applyBatch(shared, s().waiting[0] as WaitingBatch, d(1), data);
		expect(Object.keys(later.plan.dates)).toEqual([d(3)]);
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
	});

	it("brings a line back when the plan needs more than was bought, not when it needs less", () => {
		const store = make(addMeal(EMPTY_PLAN, d(0), "dal"));
		const s = () => store.getState();
		tap(store, "onion");
		tap(store, "salt");
		expect(ticked(store, "onion")).toBe(true);

		s().addMeal(d(1), "tacos"); // more onion
		expect(ticked(store, "onion")).toBe(false);
		expect(ticked(store, "salt")).toBe(true);

		tap(store, "onion");
		s().removeMeal(id(store, d(1), 0)); // less onion: still bought
		expect(ticked(store, "onion")).toBe(true);
		tap(store, "onion");
		expect(ticked(store, "onion")).toBe(false);
	});

	it("keeps ticks whatever days the list covers", () => {
		const store = make(addMeal(addMeal(EMPTY_PLAN, d(0), "dal"), d(5), "lemonade"));
		const s = () => store.getState();
		tap(store, "lemon");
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
		tap(store, "onion"); // 150 g
		s().setRange("all"); // 250 g
		expect(ticked(store, "onion")).toBe(false);
		s().setRange({ days: 1 });
		expect(ticked(store, "onion")).toBe(true); // today's still is
		s().setRange("all");
		tap(store, "onion");
		s().setRange({ days: 1 });
		expect(ticked(store, "onion")).toBe(true);
	});

	it("forgets a tick once nothing from today on needs it", () => {
		const store = make(addMeal(addMeal(EMPTY_PLAN, d(0), "dal"), d(5), "lemonade"));
		const s = () => store.getState();
		for (const key of ["onion", "salt", "lemon"]) tap(store, key);
		s().setToday(d(1)); // dal's day has passed
		expect(Object.keys(s().grocery.ticks)).toEqual(["lemon"]);
		s().removeMeal(id(store, d(5), 0));
		expect(s().grocery.ticks).toEqual({});
	});

	it("clears meals or everything, and the ticks either way", () => {
		const store = make(addMeal(EMPTY_PLAN, d(0), "dal"));
		const s = () => store.getState();
		s().addExtra({ kind: "custom", name: "Soap", quantity: null });
		tap(store, "onion");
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
		tap(store, "onion");
		s().changeMeal(id(store, d(0), 1), { kind: "set", key: "onion", amount: 3 });
		expect(line(store, "onion").amount).toBe(450);
		expect(ticked(store, "onion")).toBe(false); // it needs more now
		// It is sent with how many it is for: dal serves 4.
		expect(s().waiting.at(-1)?.edits).toMatchObject([
			{ do: "changeMeal", change: { kind: "set", key: "onion", amount: 3, servings: 4 } },
		]);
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

describe("bought and have it", () => {
	const soap = { kind: "custom", name: "Soap", quantity: "2" } as const;
	const keys = (store: ReturnType<typeof make>) =>
		allLines(groceryList(store.getState(), data)).map((l) => l.key);

	it("an extra leaves the plan, with a purchase only when it was bought, and undo restores both", () => {
		const store = make();
		const s = () => store.getState();
		s().addExtra(soap);
		const { plan } = s();
		const back = s().clearLine(line(store, "custom:soap"), "bought");
		expect(s().plan.extras).toEqual([]);
		expect(s().purchases).toMatchObject([
			{ date: TODAY, key: "custom:soap", name: "Soap", quantities: { '"2"': 1 }, extra: true },
		]);
		back?.();
		expect(s().plan).toEqual(plan);
		expect(s().purchases).toEqual([]);

		const again = s().clearLine(line(store, "custom:soap"), "have");
		expect(s().plan.extras).toEqual([]);
		expect(s().purchases).toEqual([]);
		again?.();
		expect(s().plan).toEqual(plan);
	});

	it("what the plan needs stays, struck through, and one tap undoes a mistake", () => {
		const store = make(addMeal(EMPTY_PLAN, d(0), "dal"));
		const s = () => store.getState();
		expect(s().clearLine(line(store, "onion"), "bought")).toBeNull();
		s().clearLine(line(store, "salt"), "have");
		expect(keys(store)).toEqual(["onion", "salt"]);
		expect([ticked(store, "onion"), ticked(store, "salt")]).toEqual([true, true]);
		expect(s().purchases.map((p) => p.key)).toEqual(["onion"]);
		s().bringBack(line(store, "onion"));
		expect(ticked(store, "onion")).toBe(false);
		expect(s().purchases).toEqual([]);
	});

	it("for one meal: covers what its day needs, not later meals or the extras", () => {
		const plan = addExtra(addMeal(addMeal(EMPTY_PLAN, d(0), "dal"), d(3), "dal"), {
			kind: "catalog",
			key: "onion",
			amount: 100,
			unit: "g",
		});
		const store = make(plan);
		const s = () => store.getState();
		s().setRange({ days: 1 }); // whatever this phone's list covers
		const needs = (date: string) =>
			mealNeeds(s().plan, s().grocery.ticks, TODAY, data).get(idAt(plan, date, 0)) ?? [];
		const clear = (date: string, how: "bought" | "have") => {
			const onion = needs(date).find(({ own }) => own.key === "onion");
			return onion && s().clearLine(onion.upTo, how, date);
		};
		const left = () => [d(0), d(3)].map((date) => toBuy(needs(date)));

		expect(left()).toEqual([2, 2]);
		expect(clear(d(0), "bought")).toBeNull();
		expect(left()).toEqual([1, 2]);
		expect(s().plan.extras).toHaveLength(1);
		expect(s().purchases).toMatchObject([{ key: "onion", quantities: { total: 150 } }]);
		clear(d(3), "bought"); // only what is new
		expect(left()).toEqual([1, 1]);
		expect(s().purchases[1]).toMatchObject({ quantities: { total: 150 } });
		expect(ticked(store, "onion")).toBe(false); // the extra is still to buy
	});

	it("does nothing for a line the other phone has just cleared", () => {
		const store = make();
		store.getState().addExtra(soap);
		const shown = line(store, "custom:soap");
		store.getState().clearLine(shown, "bought");
		expect(store.getState().clearLine(shown, "bought")).toBeNull();
		expect(store.getState().purchases).toHaveLength(1);
	});
});

describe("sharing", () => {
	/** The household's server, and what it says after a phone's oldest waiting change. */
	const server = () => {
		let rev = 0;
		let shared: Shared = { plan: EMPTY_PLAN, ticks: NO_TICKS, purchases: [] };
		const state = (done?: string): ServerMessage => ({
			type: "state",
			rev,
			...shared,
			...(done ? { done } : {}),
		});
		const take = (store: ReturnType<typeof make>) => {
			const [batch] = store.getState().waiting;
			if (!batch) throw new Error("nothing is waiting");
			if (!batch.first || rev === 0) {
				shared = applyBatch(shared, batch, TODAY, data);
				rev++;
			}
			return state(batch.id);
		};
		return { state, take };
	};
	const names = (store: ReturnType<typeof make>) =>
		store.getState().plan.extras.map(({ item }) => (item.kind === "custom" ? item.name : item.key));
	const custom = (name: string) => ({ kind: "custom", name, quantity: null }) as const;

	it("shows a change at once, and forgets it only when the server has it", () => {
		const store = make();
		const home = server();
		store.getState().receive(home.state());
		store.getState().addExtra(custom("Soap"));
		expect(names(store)).toEqual(["Soap"]);
		expect(store.getState().waiting).toHaveLength(1);
		store.getState().receive(home.state()); // news from before it arrived there
		expect(names(store)).toEqual(["Soap"]);
		const before = store.getState().plan;
		store.getState().receive(home.take(store));
		expect(store.getState().waiting).toEqual([]);
		expect(store.getState().plan).toBe(before); // nothing to draw again
	});

	it("puts this phone's changes on top of what the other one did meanwhile", () => {
		const [a, b] = [make(), make()];
		const home = server();
		for (const store of [a, b]) store.getState().receive(home.state());
		a.getState().addMeal(d(0), "dal");
		const planned = home.take(a);
		for (const store of [a, b]) store.getState().receive(planned);

		// No connection: one buys the onions, the other plans more people and candles.
		tap(b, "salt");
		a.getState().setServings(id(a, d(0), 0), 6);
		a.getState().addExtra(custom("Candles"));
		while (a.getState().waiting.length > 0) a.getState().receive(home.take(a));
		b.getState().receive(home.state());
		expect(names(b)).toEqual(["Candles"]);
		expect(ticked(b, "salt")).toBe(true);
		const last = home.take(b);
		for (const store of [a, b]) store.getState().receive(last);
		expect(a.getState().plan).toEqual(b.getState().plan);
		expect(a.getState().grocery).toEqual(b.getState().grocery);
		expect(on(a, d(0))).toEqual([{ recipe: "dal", servings: 6 }]);
	});

	it("gives an empty household the plan of the first phone, not of the second", () => {
		const first = make(addMeal(EMPTY_PLAN, d(1), "dal"));
		const second = make(addMeal(EMPTY_PLAN, d(1), "tacos"));
		first.getState().addExtra(custom("Soap")); // before it ever connected
		const home = server();
		// Both hear that there is nothing yet; the first is quicker.
		for (const store of [first, second]) store.getState().receive(home.state());
		expect(on(first, d(1))).toEqual([{ recipe: "dal" }]);
		for (let i = 0; i < 2; i++) first.getState().receive(home.take(first));
		second.getState().receive(home.take(second));
		for (const store of [first, second]) {
			expect(store.getState().waiting).toEqual([]);
			expect(on(store, d(1))).toEqual([{ recipe: "dal" }]);
			expect(names(store)).toEqual(["Soap"]);
		}
	});

	it("takes back a change the server refuses", () => {
		const store = make();
		store.getState().receive(server().state());
		store.getState().addExtra(custom("Soap"));
		store.getState().receive({ type: "refused", id: store.getState().waiting[0]?.id ?? "" });
		expect(names(store)).toEqual([]);
		expect(store.getState().waiting).toEqual([]);
	});

	it("sends nothing for what changes nothing, or is this phone's own", () => {
		const store = make(addMeal(EMPTY_PLAN, d(0), "dal"));
		const s = () => store.getState();
		s().moveMeal(id(store, d(0), 0), d(0), 0);
		s().setServings(id(store, d(0), 0), 4);
		s().removeExtra("gone");
		s().setRange({ days: 3 });
		expect(s().waiting).toEqual([]);
	});
});

describe("the household's own recipes", () => {
	const entry = (id: string, ingredient: string, servings: number) => ({
		id,
		version: 1,
		hidden: false,
		recipe: recipeFile(id, servings, [{ ingredient, amount: 100, unit: "g" }]).json,
	});
	const ingredients = { "seitan-x1y2": { name: "Seitan", unit: "g", aisle: "Pantry" } };
	const own = { rev: "a", recipes: [entry("bowl-k3f9", "seitan-x1y2", 2)], ingredients };
	const state = (more = {}) =>
		({ type: "state", rev: 1, plan: EMPTY_PLAN, ticks: {}, ...more }) as const;

	it("arrive with the plan that names them, and stay when a message has none", () => {
		const store = createAppStore(data, TODAY, NOTHING_STORED, testId);
		const plan = addMeal(EMPTY_PLAN, TODAY, "bowl-k3f9");
		const ticks = { "seitan-x1y2": { total: 100 } };
		store.getState().receive(state({ plan, ticks, recipes: own }));
		const s = store.getState();
		expect(allLines(groceryList(s, s.data)).map(({ name }) => name)).toEqual(["Seitan"]);
		expect(s.grocery.ticks).toEqual(ticks);
		expect(s.own).toEqual(own);

		store.getState().receive(state({ plan, ticks }));
		expect(store.getState().data).toBe(s.data);
		expect(store.getState().own).toBe(s.own);
		// The same ones again, as after connecting: nothing to redraw.
		store.getState().receive(state({ plan, ticks, recipes: { ...own } }));
		expect(store.getState().data).toBe(s.data);
		// All of them are gone, as after putting the database back.
		store.getState().receive(state({ recipes: { rev: "", recipes: [], ingredients: {} } }));
		expect(store.getState().data).toBe(data);
	});

	it("are there from the start when the phone has kept them", () => {
		const store = createAppStore(data, TODAY, NOTHING_STORED, testId, own);
		store.getState().addMeal(TODAY, "bowl-k3f9", 2); // its own servings, so none are stored
		expect(store.getState().waiting[0]?.edits[0]).not.toHaveProperty("servings");
	});

	it("shows what is being cooked at once, and keeps it when the server answers", () => {
		const store = make();
		const s = () => store.getState();
		s().goToStep(2); // nothing is being cooked
		expect(s().waiting).toEqual([]);
		s().startCooking("dal", 6);
		s().goToStep(1);
		s().startTimer("Rice", 10, 1000);
		expect(s().cooking).toMatchObject({
			recipe: "dal",
			servings: 6,
			step: 1,
			timers: [{ name: "Rice", ends: 601_000 }],
		});
		const cooked = s().cooking;
		let shared: Shared = s().base;
		for (const batch of s().waiting) shared = applyBatch(shared, batch, TODAY, data);
		for (const { id } of s().waiting) s().receive({ type: "state", rev: 1, ...shared, done: id });
		expect(s().waiting).toEqual([]);
		expect(s().cooking).toEqual(cooked);
		s().finishCooking();
		expect(s().cooking).toBeNull();
		if (cooked) s().resumeCooking(cooked);
		expect(s().cooking).toEqual(cooked);
		s().setToday(d(2));
		expect(s().cooking).toBeNull();
	});

	it("puts this person's heart on a recipe at once, and keeps the others'", () => {
		const store = make();
		const s = () => store.getState();
		s().setHeart("dal", true); // nobody knows whose phone it is
		expect(s().waiting).toEqual([]);
		const people = { ada: "Ada", bob: "Bob" };
		const nothing = { type: "state", rev: 1, plan: EMPTY_PLAN, ticks: NO_TICKS } as const;
		expect([s().household, s().unused]).toEqual([null, false]);
		const household = { id: "home", name: "Ours" };
		s().receive({ ...nothing, hearts: { dal: ["bob"] }, household, you: "ada", people });
		expect(s().household).toBe("Ours");
		s().setHeart("dal", true);
		expect(s().hearts).toEqual({ dal: ["ada", "bob"] });
		expect(s().waiting).toHaveLength(1);
		// Bob takes his off meanwhile; later messages don't repeat who is who.
		s().receive({ ...nothing, rev: 2 });
		expect(s().hearts).toEqual({ dal: ["ada"] });
		expect([s().you, s().people]).toEqual(["ada", people]);
		s().receive({ ...nothing, rev: 3, hearts: { dal: ["ada"] }, done: s().waiting[0]?.id ?? "" });
		expect(s().waiting).toEqual([]);
		s().setHeart("dal", false);
		expect(s().hearts).toEqual({});
	});
});
