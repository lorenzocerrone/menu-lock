import { describe, expect, it } from "vitest";
import type { Edit, Shared } from "./edits";
import { fixtureData, recipeFile } from "./fixtures";
import { aggregate, allLines } from "./grocery";
import {
	applyBatch,
	batchSchema,
	notLater,
	passed,
	phoneDay,
	rebuild,
	settle,
	signedBy,
	withoutTickedExtras,
} from "./household";
import { EMPTY_PLAN } from "./plan";
import type { Purchase } from "./purchases";
import { NO_TICKS } from "./ticks";

const SUN = "2026-10-25";
const MON = "2026-10-26";
const TUE = "2026-10-27";
const data = fixtureData([recipeFile("dal", 4, [{ ingredient: "onion", amount: 1 }])]);
const nothing: Shared = { plan: EMPTY_PLAN, ticks: NO_TICKS, purchases: [] };
const send = (shared: Shared, today: string, ...edits: Edit[]) =>
	applyBatch(shared, { id: "b", edits }, today, data);

const dal = (id: string, date: string): Edit => ({ do: "addMeal", id, date, recipe: "dal" });
const onion: Edit = { do: "tick", key: "onion", quantities: { total: 150 } };

const onions = (date: string): Purchase => ({
	id: "p",
	date,
	key: "onion",
	name: "Onion",
	unit: "g",
	quantities: { total: 150 },
});

describe("a batch", () => {
	it("is applied in order, and past days stay for two weeks", () => {
		const sunday = send(nothing, SUN, dal("a", SUN), dal("b", MON), onion);
		expect(sunday.ticks).toEqual({ onion: { total: 150 } });
		const monday = send(sunday, MON, { do: "setServings", id: "b", servings: 6 });
		expect(monday.plan.dates).toEqual({
			[SUN]: [{ id: "a", recipe: "dal" }],
			[MON]: [{ id: "b", recipe: "dal", servings: 6 }],
		});
		expect(monday.ticks).toEqual({ onion: { total: 150 } }); // Monday's dal still needs it
	});

	it("can still change a day that has passed, until it is two weeks ago", () => {
		const sunday = send(nothing, SUN, dal("a", SUN));
		const move: Edit = { do: "moveMeal", id: "a", date: "2026-11-20" };
		expect(Object.keys(send(sunday, TUE, move).plan.dates)).toEqual(["2026-11-20"]);
		expect(send(sunday, "2026-11-08", { do: "remove", ids: ["a"] }).plan.dates).toEqual({});
		expect(send(sunday, "2026-11-09", move).plan.dates).toEqual({});
	});

	it("hands over the meals it drops for being too long ago, and those sent too late", () => {
		const sunday = send(nothing, SUN, dal("a", SUN), dal("b", MON));
		const ids = (today: string, ...edits: Edit[]) =>
			passed(sunday, { id: "b", edits }, today, data).map((meal) => meal.id);
		expect(ids("2026-11-08")).toEqual([]);
		expect(ids("2026-11-09")).toEqual(["a"]);
		// Too late to move or remove it.
		expect(ids("2026-11-09", { do: "moveMeal", id: "a", date: "2026-11-20" })).toEqual(["a"]);
		expect(ids("2026-11-09", { do: "remove", ids: ["a", "b"] })).toEqual(["a"]);
		expect(ids("2026-11-09", dal("late", "2026-10-20"))).toEqual(["a", "late"]);
	});

	it("doesn't count last time's shopping for a meal added after it was eaten", () => {
		const sunday = send(nothing, SUN, dal("a", SUN), onion);
		expect(send(sunday, TUE, dal("b", TUE)).ticks).toEqual({});
	});

	it("drops ticks for what nothing needs", () => {
		expect(send(nothing, SUN, onion).ticks).toEqual({});
	});
});

describe("purchases", () => {
	it("are today's only; the server keeps the others", () => {
		const sunday = send(nothing, SUN, { do: "buy", purchase: onions(SUN) });
		expect(sunday.purchases).toHaveLength(1);
		expect(send(sunday, MON, dal("a", MON)).purchases).toEqual([]);
	});

	it("can't be from the future", () => {
		const buy = (date: string): Edit => ({ do: "buy", purchase: onions(date) });
		expect(notLater([buy(TUE), buy(SUN), onion], MON)).toEqual([buy(MON), buy(SUN), onion]);
	});
});

it("extras ticked before phase 2b leave the list, what else was ticked stays", () => {
	const old = send(
		nothing,
		SUN,
		dal("a", MON),
		onion,
		{ do: "addExtra", id: "soap", item: { kind: "custom", name: "Soap", quantity: null } },
		{ do: "addExtra", id: "foil", item: { kind: "custom", name: "Foil", quantity: null } },
		{ do: "tick", key: "custom:soap", quantities: {} },
	);
	const now = withoutTickedExtras(old, SUN, data);
	expect(now.plan.extras.map((e) => e.id)).toEqual(["foil"]);
	expect(now.ticks).toEqual({ onion: { total: 150 } });
	expect(now.plan.dates).toEqual(old.plan.dates);
});

describe("what a phone sends", () => {
	const parse = (edits: unknown[], more: object = {}) =>
		batchSchema.safeParse({ id: "b", today: SUN, edits, ...more });

	it("is read as it was sent, for every kind of edit", () => {
		const milk = { kind: "catalog", key: "milk", amount: 1, unit: "l" } as const;
		const soap = { kind: "custom", name: "Soap", quantity: null } as const;
		const changes = [
			{ kind: "skip", key: "salt" },
			{ kind: "swap", key: "onion", for: "leek", amount: 2, unit: "pcs" },
			{ kind: "set", key: "onion" },
			{ kind: "add", key: "lemon", amount: 0.5 },
			{ kind: "swapFree", key: "onion", name: "Shallots", quantity: "a few" },
			{ kind: "addFree", key: "custom:love", name: "Love", quantity: null },
		] as const;
		const edits: Edit[] = [
			dal("a", SUN),
			{ do: "addMeal", id: "a", date: SUN, recipe: "dal", servings: 6 },
			{ do: "addItem", id: "a", date: SUN, item: milk, buy: true },
			{ do: "addExtra", id: "a", item: soap },
			{ do: "remove", ids: ["a", "b"] },
			{ do: "moveMeal", id: "a", date: MON },
			{ do: "moveMeal", id: "a", date: MON, index: 0 },
			{ do: "setServings", id: "a", servings: null },
			{ do: "setItem", id: "a", buy: false },
			{ do: "setItem", id: "a", item: milk },
			...changes.map((change): Edit => ({ do: "changeMeal", id: "a", change })),
			{ do: "resetChange", id: "a", key: "salt" },
			onion,
			{ do: "tick", key: "custom:toilet paper", quantities: { '"1 pack"': 1 } },
			{ do: "untick", key: "onion" },
			{ do: "buy", purchase: onions(SUN) },
			{ do: "buy", purchase: { ...onions(SUN), unit: null, planned: true, extra: true } },
			{ do: "unbuy", ids: ["p"] },
		];
		expect(parse(edits).data?.edits).toEqual(edits);
	});

	it.each<[string, unknown]>([
		["an unknown edit", { do: "explode" }],
		["a date that doesn't exist", dal("a", "2026-02-30")],
		["an id with odd characters", dal("day:1", SUN)],
		["no servings at all", { do: "setServings", id: "a", servings: 0 }],
		["a negative amount", { do: "tick", key: "onion", quantities: { total: -1 } }],
		["a key every object has", { do: "tick", key: "__proto__", quantities: {} }],
		[
			"a very long name",
			{ do: "addExtra", id: "a", item: { kind: "custom", name: "x".repeat(501), quantity: null } },
		],
	])("is refused whole with %s", (_, edit) => {
		expect(parse([dal("ok", SUN), edit]).success).toBe(false);
	});

	it("needs an id, a date and at least one edit", () => {
		expect(parse([]).success).toBe(false);
		expect(parse([onion], { id: "" }).success).toBe(false);
		expect(parse([onion], { today: "today" }).success).toBe(false);
	});
});

it("goes by the phone's date, unless its clock is wrong", () => {
	expect(phoneDay(SUN, MON)).toBe(SUN);
	expect(phoneDay(TUE, MON)).toBe(TUE);
	expect(phoneDay("2027-10-26", MON)).toBe(MON);
	expect(phoneDay("2020-01-01", MON)).toBe(MON);
});

describe("a recipe that serves another number after an update of the app (#44)", () => {
	const now = fixtureData([recipeFile("dal", 2, [{ ingredient: "onion", amount: 1 }])]);
	const add: Edit = { do: "addMeal", id: "a", date: SUN, recipe: "dal", servings: 4 };
	const three = { kind: "set", key: "onion", amount: 3 } as const;
	/** What the meal for 4 needs: 3 onions of 150 g. */
	const needs = (shared: Shared) =>
		allLines(aggregate(shared.plan, SUN, SUN, now)).map((line) => line.amount);

	it("leaves the amounts set by hand as they were", () => {
		// As an older app sends it: without how many it is for. The recipe served 4.
		const before = send(nothing, SUN, add, { do: "changeMeal", id: "a", change: three });
		expect(before.plan.dates[SUN]).toMatchObject([{ changes: [{ ...three, servings: 4 }] }]);
		expect(needs(before)).toEqual([450]);
		const after = applyBatch(before, { id: "c", edits: [dal("b", TUE)] }, SUN, now);
		expect(needs(after)).toEqual([450]);
	});

	it("understands an amount set offline, before the update", () => {
		const change = { ...three, servings: 4 };
		const batch = batchSchema.parse({
			id: "late",
			today: SUN,
			edits: [add, { do: "changeMeal", id: "a", change }],
		});
		expect(needs(applyBatch(nothing, batch, SUN, now))).toEqual([450]);
	});

	it("changes nothing in a plan where every amount says how many it is for", () => {
		const settled = send(nothing, SUN, add, { do: "changeMeal", id: "a", change: three });
		expect(settle(settled, SUN, now)).toBe(settled);
	});
});

describe("a plan from before it was shared", () => {
	const plan: Shared = send(
		nothing,
		SUN,
		{ do: "addMeal", id: "a", date: SUN, recipe: "dal", servings: 6 },
		{ do: "changeMeal", id: "a", change: { kind: "set", key: "onion", amount: 3 } },
		dal("b", TUE),
		{ do: "addItem", id: "c", date: MON, item: { kind: "catalog", key: "milk" }, buy: true },
		{ do: "addItem", id: "d", date: MON, item: { kind: "catalog", key: "egg" }, buy: false },
		{ do: "addExtra", id: "e", item: { kind: "custom", name: "Soap", quantity: "2" } },
		onion,
	);

	it("is made again from edits, ids and ticks included", () => {
		expect(send(nothing, SUN, ...rebuild(plan))).toEqual(plan);
		expect(rebuild(nothing)).toEqual([]);
	});

	it("is not held back by one thing the server would refuse", () => {
		const odd = structuredClone(plan);
		odd.plan.extras.push({
			id: "f",
			item: { kind: "custom", name: "x".repeat(999), quantity: null },
		});
		expect(send(nothing, SUN, ...rebuild(odd))).toEqual(plan);
	});
});

describe("hearts", () => {
	const heart = (person: string): Edit => ({ do: "heart", recipe: "dal", person, on: true });

	it("count only from the person who is signed in", () => {
		const edits = [heart("ada"), onion, heart("bob")];
		expect(signedBy(edits, "ada")).toEqual([heart("ada"), onion]);
	});

	it("outlive the days of the plan", () => {
		const liked = send(nothing, SUN, heart("ada"));
		expect(settle(liked, "2027-06-01", data).hearts).toEqual({ dal: ["ada"] });
	});
});
