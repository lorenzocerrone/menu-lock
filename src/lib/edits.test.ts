import { describe, expect, it } from "vitest";
import type { Cooking } from "./cooking";
import { applyEdit, type Edit, type Shared } from "./edits";
import { EMPTY_PLAN } from "./plan";
import type { Purchase } from "./purchases";
import { NO_TICKS } from "./ticks";

const MON = "2026-10-26";
const TUE = "2026-10-27";
const soap = { kind: "custom", name: "Soap", quantity: null } as const;
const milk = { kind: "catalog", key: "milk", amount: 1, unit: "l" } as const;

const bought: Purchase = {
	id: "p1",
	date: MON,
	key: "onion",
	name: "Onion",
	unit: "g",
	quantities: { total: 250 },
	planned: true,
};

const cooking: Cooking = {
	id: "c1",
	date: MON,
	recipe: "dal",
	meal: "dal",
	servings: 6,
	step: 1,
	timers: [{ name: "Rice", ends: 1000 }],
};

const apply = (shared: Shared, ...edits: Edit[]) => edits.reduce(applyEdit, shared);
const start = apply(
	{ plan: EMPTY_PLAN, ticks: NO_TICKS, purchases: [] },
	{ do: "addMeal", id: "dal", date: MON, recipe: "dal", servings: 6 },
	{ do: "addMeal", id: "soup", date: MON, recipe: "soup" },
	{ do: "addItem", id: "milk", date: TUE, item: milk, buy: false },
	{ do: "addExtra", id: "soap", item: soap },
	{ do: "tick", key: "onion", quantities: { total: 250 } },
	{ do: "addMeal", id: "changed", date: TUE, recipe: "dal" },
	{ do: "changeMeal", id: "changed", change: { kind: "skip", key: "salt" } },
	{ do: "buy", purchase: bought },
	{ do: "cook", cooking },
);

/** One of each, all of which change `start`. */
const EVERY: { [K in Edit["do"]]: Extract<Edit, { do: K }> } = {
	addMeal: { do: "addMeal", id: "new", date: MON, recipe: "tacos" },
	addItem: { do: "addItem", id: "new", date: MON, item: soap, buy: true },
	addExtra: { do: "addExtra", id: "new", item: milk },
	remove: { do: "remove", ids: ["dal", "milk", "soap"] },
	moveMeal: { do: "moveMeal", id: "dal", date: TUE, index: 0 },
	setServings: { do: "setServings", id: "dal", servings: null },
	setItem: { do: "setItem", id: "milk", buy: true, item: { ...milk, amount: 2 } },
	changeMeal: { do: "changeMeal", id: "dal", change: { kind: "skip", key: "salt" } },
	resetChange: { do: "resetChange", id: "changed", key: "salt" },
	tick: { do: "tick", key: "salt", quantities: {} },
	untick: { do: "untick", key: "onion" },
	buy: { do: "buy", purchase: { ...bought, id: "p2", extra: true } },
	unbuy: { do: "unbuy", ids: ["p1"] },
	cook: { do: "cook", cooking: { ...cooking, id: "c2", recipe: "soup" } },
	goToStep: { do: "goToStep", id: "c1", step: 3 },
	markStep: { do: "markStep", id: "c1", step: 4, done: true },
	setTimer: { do: "setTimer", id: "c1", timer: { name: "Rice", ends: 2000 } },
	clearTimer: { do: "clearTimer", id: "c1", name: "Rice" },
	finishCooking: { do: "finishCooking", id: "c1" },
	heart: { do: "heart", recipe: "dal", person: "ada", on: true },
};

describe("edits", () => {
	it("build a plan", () => {
		expect(start).toEqual({
			plan: {
				dates: {
					[MON]: [
						{ id: "dal", recipe: "dal", servings: 6 },
						{ id: "soup", recipe: "soup" },
					],
					[TUE]: [
						{ id: "milk", item: milk },
						{ id: "changed", recipe: "dal", changes: [{ kind: "skip", key: "salt" }] },
					],
				},
				extras: [{ id: "soap", item: soap }],
			},
			ticks: { onion: { total: 250 } },
			purchases: [bought],
			cooking,
		});
	});

	it.each(Object.values(EVERY))("$do: sent twice, or as JSON, is the same as once", (edit) => {
		const once = applyEdit(start, edit);
		expect(once).not.toEqual(start);
		expect(applyEdit(once, edit)).toEqual(once);
		expect(applyEdit(start, JSON.parse(JSON.stringify(edit)))).toEqual(once);
	});

	it("to different things end the same in either order", () => {
		const move: Edit = { do: "moveMeal", id: "soup", date: TUE };
		const edits = [EVERY.setServings, EVERY.tick, EVERY.setItem, move];
		expect(apply(start, ...[...edits].reverse())).toEqual(apply(start, ...edits));
	});

	it("change nothing when what they are about is gone", () => {
		const { moveMeal, setServings, changeMeal, setItem, remove } = EVERY;
		const gone = applyEdit(start, remove);
		for (const edit of [moveMeal, setServings, changeMeal, setItem, remove])
			expect(applyEdit(gone, edit)).toBe(gone);
	});

	it("about cooking change nothing once another dish is cooked, or none", () => {
		const { cook, goToStep, setTimer, clearTimer, finishCooking } = EVERY;
		for (const after of [applyEdit(start, cook), applyEdit(start, finishCooking)])
			for (const edit of [goToStep, setTimer, clearTimer, finishCooking])
				expect(applyEdit(after, edit)).toBe(after);
	});

	it("add nothing under an id that is taken, by a meal or an extra", () => {
		expect(applyEdit(start, { ...EVERY.addMeal, id: "soap" })).toBe(start);
		expect(applyEdit(start, { ...EVERY.addItem, id: "dal" })).toBe(start);
		expect(applyEdit(start, { ...EVERY.addExtra, id: "dal" })).toBe(start);
	});

	it("change one ingredient without undoing another's change", () => {
		const { plan } = apply(
			start,
			{ do: "changeMeal", id: "changed", change: { kind: "set", key: "onion", amount: 2 } },
			{ do: "resetChange", id: "changed", key: "salt" },
		);
		expect(plan.dates[TUE]?.[1]).toMatchObject({
			changes: [{ kind: "set", key: "onion", amount: 2 }],
		});
	});

	it("take a heart off again, and leave everything else as it is", () => {
		const liked = applyEdit(start, EVERY.heart);
		expect(liked).toEqual({ ...start, hearts: { dal: ["ada"] } });
		expect(liked.plan).toBe(start.plan);
		const off: Edit = { do: "heart", recipe: "dal", person: "ada", on: false };
		expect(applyEdit(liked, off)).toEqual({ ...start, hearts: {} });
		expect(applyEdit(start, off)).toBe(start);
	});
});
