import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { addExtra, addMeal, fixtureData, recipeFile, testId } from "./fixtures";
import { DEFAULT_GROCERY, type GroceryState } from "./grocery";
import { EMPTY_PLAN } from "./plan";
import {
	decodeStored,
	encodeStored,
	hasSomething,
	NOTHING_STORED,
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
		ticks: { onion: { total: 250 }, "custom:bread": { '"1 loaf"': 1 } },
		range: { days: 3 },
	};
	const waiting: StoredState["waiting"] = [
		{ id: "b1", edits: [{ do: "untick", key: "onion" }], first: true },
		{ id: "b2", edits: [{ do: "addMeal", id: "m", date: d(2), recipe: "soup" }] },
	];
	const purchases: StoredState["purchases"] = [
		{ id: "p", date: TODAY, key: "milk", name: "Milk", unit: "ml", quantities: { total: 1000 } },
	];
	return { plan, grocery, waiting, purchases };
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
		expect(raw).toContain('"onion":{"total":250}');
		expect(decode(raw)).toEqual(state);
		expect(decode(encodeStored(NOTHING_STORED))).toEqual(NOTHING_STORED);
		const reset = { ...state, reset: "r1", dropped: 2 };
		expect(decode(encodeStored(reset))).toEqual(reset);
		expect(encodeStored(NOTHING_STORED)).toBe(
			'{"version":1,"plan":{},"grocery":{"ticks":{},"range":"all"},"waiting":[],"purchases":[]}',
		);
	});

	it("refuses newer versions and garbage, and defaults what is missing", () => {
		expect(decode('{"version":99}')).toBeNull();
		expect(decode("not json")).toBeNull();
		expect(decode("null")).toBeNull();
		expect(decode("[]")).toBeNull();
		expect(decode("{}")).toEqual(NOTHING_STORED);
		const partial = decode('{"plan":{"dates":{"2026-10-26":["soup"]}}}');
		expect(partial?.plan.dates[d(1)]).toMatchObject([{ recipe: "soup" }]);
		expect(partial?.grocery).toEqual(DEFAULT_GROCERY);
		// An unreadable part falls back on its own; the rest is kept.
		const odd = decode(
			'{"version":1,"plan":{"days":[["oats"]]},"grocery":{"ticks":{"onion":{"total":"lots"}},"range":{"days":0}},"waiting":[{"id":"b","edits":[{"do":"explode"}]},{"id":"c","edits":[{"do":"untick","key":"egg"}]}]}',
		);
		expect(odd).toEqual({
			...NOTHING_STORED,
			waiting: [{ id: "c", edits: [{ do: "untick", key: "egg" }] }],
		});
	});

	it("keeps days for two weeks after they passed, for late changes", () => {
		const raw = encodeStored(sample());
		expect(decode(raw, d(2))?.plan.dates).toEqual(decode(raw, d(0))?.plan.dates);
		expect(decode(raw, d(30))?.plan.dates).toEqual({});
		expect(decode(raw, d(30))?.plan.extras).toHaveLength(1);
	});

	it("keeps the hearts and whose phone it is, and does without when they can't be read", () => {
		const hearts = { dal: ["ada"] };
		const state = {
			...NOTHING_STORED,
			hearts,
			cooked: { dal: "2026-01-12" },
			household: "Ours",
			you: "ada",
			people: { ada: "Ada" },
		};
		expect(decode(encodeStored(state))).toEqual(state);
		expect(
			decode('{"hearts":{"dal":"ada"},"cooked":{"dal":"soon"},"household":1,"you":7,"people":[1]}'),
		).toEqual(NOTHING_STORED);
	});
});

it("tells a phone that has something of a household from one that was only opened", () => {
	expect(hasSomething(null)).toBe(false);
	expect(hasSomething("{ broken")).toBe(false);
	expect(hasSomething(encodeStored({ ...NOTHING_STORED, people: {} }))).toBe(false);
	expect(hasSomething(encodeStored(sample()))).toBe(true);
	expect(hasSomething(encodeStored({ ...NOTHING_STORED, you: "ada" }))).toBe(true);
	const waiting = [{ id: "w", edits: [{ do: "remove" as const, ids: ["m1"] }] }];
	expect(hasSomething(encodeStored({ ...NOTHING_STORED, waiting }))).toBe(true);
});
