import { describe, expect, it } from "vitest";
import { applyEdit, editSchema, type Shared } from "./edits";
import { addItem, addMeal, fixtureData, idAt, recipeFile } from "./fixtures";
import type { WantedChange } from "./mealChanges";
import { day, EMPTY_PLAN, isItem, type Plan } from "./plan";
import { planChange } from "./planning";

const TODAY = "2026-10-25";
const data = fixtureData([
	recipeFile("stew", 4, [
		{ ingredient: "onion", amount: 2 },
		{ ingredient: "guanciale", amount: 200, unit: "g" },
		{ ingredient: "salt" },
	]),
]);
/** Planned for 2, and the recipe is for 4. */
const PLAN = addMeal(EMPTY_PLAN, TODAY, "stew", 2);

function change(plan: Plan, ...changes: WantedChange[]) {
	const shared: Shared = { plan, ticks: {}, purchases: [] };
	const meal = idAt(plan, TODAY, 0);
	const wanted = { do: "changeMeal", meal, changes } as const;
	const { edits, text, failed } = planChange(wanted, shared, TODAY, data, () => "new");
	for (const edit of edits) expect(editSchema.safeParse(edit).success).toBe(true);
	const after = edits.reduce(applyEdit, shared).plan;
	const entry = day(after, TODAY)[0];
	const stored = entry && !isItem(entry) ? entry.changes : undefined;
	return { plan: after, stored, text, failed, edits: edits.length };
}

describe("changing one planned meal for an AI app", () => {
	it("leaves one out, sets, swaps and adds, with amounts for the servings planned", () => {
		const wanted: WantedChange[] = [
			{ do: "leave_out", ingredient: "Onions" },
			{ do: "set", ingredient: "salt", quantity: "5 g" },
			{ do: "swap", ingredient: "guanciale", instead: "salmon", quantity: "150g" },
			{ do: "add", ingredient: "egg", quantity: "3" },
		];
		const once = change(PLAN, ...wanted);
		// Stored for the recipe's own servings, as the app does.
		expect(once.stored).toEqual([
			{ kind: "skip", key: "onion" },
			{ kind: "set", key: "salt", amount: 10, unit: "g", servings: 4 },
			{ kind: "swap", key: "guanciale", for: "salmon", amount: 300, unit: "g", servings: 4 },
			{ kind: "add", key: "egg", amount: 6, servings: 4 },
		]);
		expect(once.text).toMatch(/^Changed: STEW, serves 2, changed \(without Onion, .*Egg 3/);
		expect(once.text).toContain("instead of Guanciale");
		const twice = change(once.plan, ...wanted);
		expect(twice).toMatchObject({ plan: once.plan, edits: 0, failed: undefined });
		expect(twice.text).toMatch(/^Already so: STEW/);
	});

	it("puts things back, by the name of either", () => {
		const { plan } = change(
			PLAN,
			{ do: "leave_out", ingredient: "onion" },
			{ do: "swap", ingredient: "guanciale", instead: "salmon" },
			{ do: "add", ingredient: "egg" },
		);
		for (const name of ["guanciale", "salmon"])
			expect(
				change(
					plan,
					{ do: "put_back", ingredient: "onion" },
					{ do: "put_back", ingredient: name },
					{ do: "put_back", ingredient: "egg" },
				).stored,
			).toBeUndefined();
		expect(change(PLAN, { do: "put_back", ingredient: "onion" })).toMatchObject({ edits: 0 });
		// Swapping back is the same; leaving out what was added too.
		expect(
			change(plan, { do: "swap", ingredient: "salmon", instead: "guanciale" }).stored,
		).toHaveLength(2);
		expect(change(plan, { do: "leave_out", ingredient: "egg" }).stored).toHaveLength(2);
	});

	it("changes what was changed before, and keeps an amount it isn't told", () => {
		const swap = { do: "swap", ingredient: "guanciale", instead: "salmon" } as const;
		const { plan } = change(PLAN, { ...swap, quantity: "150 g" });
		expect(change(plan, swap)).toMatchObject({ edits: 0 });
		const more = { do: "set", ingredient: "salmon", quantity: "0.2 kg" } as const;
		expect(change(plan, more).stored).toEqual([
			{ kind: "swap", key: "guanciale", for: "salmon", amount: 0.4, unit: "kg", servings: 4 },
		]);
		// By the recipe's own name, that one comes back.
		expect(change(plan, { ...more, ingredient: "guanciale" }).stored).toMatchObject([
			{ kind: "set", key: "guanciale" },
		]);
		const added = change(PLAN, { do: "add", ingredient: "egg", quantity: "1" }).plan;
		expect(
			change(added, { do: "swap", ingredient: "egg", instead: "lemon", quantity: "1" }).stored,
		).toEqual([{ kind: "add", key: "lemon", amount: 2, servings: 4 }]);
	});

	it("doesn't call it a change when the amount is what it was", () => {
		expect(
			change(
				PLAN,
				{ do: "set", ingredient: "guanciale", quantity: "0.1 kg" },
				{ do: "set", ingredient: "salt", quantity: "To taste" },
			),
		).toMatchObject({ edits: 0, failed: undefined });
	});

	it("keeps something it doesn't know as written, and says so", () => {
		const swapped = change(PLAN, {
			do: "swap",
			ingredient: "guanciale",
			instead: "smoked tempeh",
			quantity: "1 block",
		});
		expect(swapped.stored).toEqual([
			{ kind: "swapFree", key: "guanciale", name: "Smoked tempeh", quantity: "1 block" },
		]);
		expect(swapped.text).toContain("not added up with the rest: Smoked tempeh 1 block");
		const set = { do: "set", ingredient: "smoked tempeh", quantity: "2 blocks" } as const;
		expect(change(swapped.plan, set).stored).toMatchObject([{ quantity: "2 blocks" }]);
		const added = change(PLAN, { do: "add", ingredient: "sumac" });
		expect(added.stored).toEqual([
			{ kind: "addFree", key: "custom:sumac", name: "Sumac", quantity: null },
		]);
		expect(change(added.plan, { do: "leave_out", ingredient: "Sumac" }).stored).toBeUndefined();
	});

	it("swaps one in to taste, or makes it so later (#52)", () => {
		const swap = { do: "swap", ingredient: "guanciale", instead: "egg" } as const;
		const stored = [{ kind: "swap", key: "guanciale", for: "egg", toTaste: true }];
		const at = change(PLAN, { ...swap, quantity: "to taste" });
		expect(at.stored).toEqual(stored);
		expect(at.text).toContain("Egg to taste");
		expect(change(at.plan, { ...swap, quantity: "to taste" }).edits).toBe(0);
		const first = change(PLAN, { ...swap, quantity: "2" });
		const set = { do: "set", ingredient: "egg", quantity: "to taste" } as const;
		expect(change(first.plan, set).stored).toEqual(stored);
		// And an amount again.
		expect(change(at.plan, { ...set, quantity: "3" }).stored?.[0]).not.toHaveProperty("toTaste");
	});

	it("changes nothing when one can't be done, and says what the meal has", () => {
		const { edits, failed, text } = change(
			PLAN,
			{ do: "leave_out", ingredient: "onion" },
			{ do: "leave_out", ingredient: "chicken" },
			{ do: "add", ingredient: "salt", quantity: "3 g" },
			{ do: "swap", ingredient: "guanciale", instead: "salt" },
			{ do: "set", ingredient: "guanciale", quantity: "a bit" },
		);
		expect([edits, failed]).toEqual([0, true]);
		expect(text).toContain('"chicken" is not in this meal');
		expect(text).toContain("Salt is in this meal already");
		expect(text).toContain("leave out Guanciale, and set how much");
		expect(text).toContain('"a bit" is not an amount');
		expect(text).toMatch(/This meal has: Onion 1, Guanciale 100 g, Salt to taste\.$/);
	});

	it("has nothing to change in an extra, or a meal that is gone", () => {
		const extra = addItem(EMPTY_PLAN, TODAY, { kind: "catalog", key: "egg" }, true);
		expect(change(extra, { do: "leave_out", ingredient: "egg" }).failed).toBe(true);
		const past = { ...PLAN, dates: { "2026-10-24": PLAN.dates[TODAY] ?? [] } };
		const wanted = { do: "changeMeal", meal: idAt(PLAN, TODAY, 0), changes: [] } as const;
		const shared: Shared = { plan: past, ticks: {}, purchases: [] };
		expect(planChange(wanted, shared, TODAY, data, () => "new").failed).toBe(true);
	});
});
