import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { addExtra, addMeal, bare, fixtureData, recipeFile, testId } from "./fixtures";
import { DEFAULT_GROCERY, type GroceryState } from "./grocery";
import { EMPTY_PLAN } from "./plan";
import {
	decodeStored,
	encodeStored,
	importCookingRsPlan,
	resolveInitial,
	type StoredState,
} from "./stored";

/** A Sunday. */
const TODAY = "2026-10-25";
const d = (n: number) => addDays(TODAY, n);
const { dictionary } = fixtureData([recipeFile("r", 1, [{ ingredient: "salt" }])]);
const decode = (raw: string, today = TODAY) => decodeStored(raw, today, dictionary, testId);

function sample(): StoredState {
	let plan = addMeal(EMPTY_PLAN, d(1), "dal");
	plan = addExtra(plan, { kind: "catalog", key: "milk", amount: 1, unit: "l" });
	const grocery: GroceryState = {
		checked: [
			{ key: "onion", amount: 250, aside: [], custom: [] },
			{ key: "custom:bread", amount: null, aside: [], custom: ["1 loaf"] },
		],
		range: { days: 3 },
	};
	return { plan, grocery };
}

describe("stored state", () => {
	it("round-trips through JSON", () => {
		const state = sample();
		const raw = encodeStored(state);
		const id = state.plan.dates[d(1)]?.[0]?.id;
		expect(raw).toContain(
			`{"version":1,"plan":{"dates":{"2026-10-26":[{"recipe":"dal","id":"${id}"}]}`,
		);
		expect(raw).toContain('"range":{"days":3}');
		expect(raw).toContain('{"key":"onion","amount":250,"aside":[],"custom":[]}');
		expect(decode(raw)).toEqual(state);
		expect(decode(encodeStored({ plan: EMPTY_PLAN, grocery: DEFAULT_GROCERY }))).toEqual({
			plan: EMPTY_PLAN,
			grocery: DEFAULT_GROCERY,
		});
		expect(encodeStored({ plan: EMPTY_PLAN, grocery: DEFAULT_GROCERY })).toBe(
			'{"version":1,"plan":{},"grocery":{"checked":[],"range":"all"}}',
		);
	});

	it("refuses newer versions and garbage, and defaults what is missing", () => {
		expect(decode('{"version":99}')).toBeNull();
		expect(decode("not json")).toBeNull();
		expect(decode("null")).toBeNull();
		expect(decode("[]")).toBeNull();
		expect(decode("{}")).toEqual({ plan: EMPTY_PLAN, grocery: DEFAULT_GROCERY });
		const partial = decode('{"plan":{"dates":{"2026-10-26":["soup"]}}}');
		expect(partial?.plan.dates[d(1)]).toMatchObject([{ recipe: "soup" }]);
		expect(partial?.grocery).toEqual(DEFAULT_GROCERY);
		// An unreadable part falls back on its own; the rest is kept.
		const odd = decode(
			'{"version":1,"plan":{"days":[["oats"]]},"grocery":{"checked":[{"key":"onion","amount":"lots"}],"range":{"days":0}}}',
		);
		expect(odd).toEqual({
			plan: EMPTY_PLAN,
			grocery: { checked: [{ key: "onion", amount: null, aside: [], custom: [] }], range: "all" },
		});
	});

	it("drops the days that passed since it was stored", () => {
		const raw = encodeStored(sample());
		expect(decode(raw, d(2))?.plan.dates).toEqual({});
		expect(decode(raw, d(2))?.plan.extras).toHaveLength(1);
	});

	it("starts from the URL plan, else the stored one, always with this device's grocery state", () => {
		const storedState = sample();
		const shared = addMeal(EMPTY_PLAN, d(6), "dal");
		expect(resolveInitial(shared, storedState)).toEqual({
			plan: shared,
			grocery: storedState.grocery,
		});
		expect(resolveInitial(shared, null)).toEqual({ plan: shared, grocery: DEFAULT_GROCERY });
		expect(resolveInitial(null, storedState)).toEqual(storedState);
		expect(resolveInitial(null, null)).toEqual({ plan: EMPTY_PLAN, grocery: DEFAULT_GROCERY });
	});

	it("keeps the stored copy, with its ids, when the URL has the same plan (a reload)", () => {
		const storedState = sample();
		const reread = sample().plan; // the same plan, read from the address: other ids
		expect(reread).not.toEqual(storedState.plan);
		expect(resolveInitial(reread, storedState)).toEqual(storedState);
	});

	it("drops the ticks when the URL brings an unrelated plan, and keeps the range", () => {
		const storedState = sample();
		const unrelated = addMeal(EMPTY_PLAN, d(6), "pancakes");
		expect(resolveInitial(unrelated, storedState)).toEqual({
			plan: unrelated,
			grocery: { checked: [], range: { days: 3 } },
		});
	});

	it("imports only the plan from cooking-rs's stored state", () => {
		// As cooking-rs writes it (version 3, its own grocery state).
		const raw =
			'{"version":3,"plan":{"dates":{"2026-10-24":["old"],"2026-10-26":["dal",{"recipe":"soup","servings":6}]},' +
			'"extras":[{"name":"milk","amount":1.0,"unit":"l"},{"name":"Bread","quantity":"1 loaf"}]},' +
			'"grocery":{"checked":[{"key":"onion","subtotals":[["Mass",250.0]]}],"omitted":["salt"],"hide_to_taste":true,"range":{"days":3}}}';
		const imported = importCookingRsPlan(raw, TODAY, dictionary, testId);
		expect(imported && bare(imported)).toEqual({
			dates: { "2026-10-26": [{ recipe: "dal" }, { recipe: "soup", servings: 6 }] },
			extras: [
				{ kind: "catalog", key: "milk", amount: 1, unit: "l" },
				{ kind: "custom", name: "Bread", quantity: "1 loaf" },
			],
		});
		// Its older weekday plans are not read.
		expect(
			importCookingRsPlan('{"version":2,"plan":{"days":[["oats"]]}}', TODAY, dictionary, testId),
		).toBeNull();
		expect(importCookingRsPlan("{}", TODAY, dictionary, testId)).toBeNull();
		expect(importCookingRsPlan("nope", TODAY, dictionary, testId)).toBeNull();
	});
});
