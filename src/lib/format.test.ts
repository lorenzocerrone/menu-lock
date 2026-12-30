import { describe, expect, it } from "vitest";
import type { StepNow } from "./cooking";
import { addDays } from "./dates";
import { fixtureData, recipeFile } from "./fixtures";
import {
	formatAddedTo,
	formatAmountInput,
	formatClock,
	formatCookingAt,
	formatCount,
	formatDate,
	formatDay,
	formatDayInline,
	formatDropped,
	formatEquipment,
	formatExtra,
	formatFiltersButton,
	formatFormChanges,
	formatGroceryAmount,
	formatHearts,
	formatKept,
	formatKeptDetails,
	formatLeft,
	formatLikedBy,
	formatLineAmount,
	formatLineChange,
	formatLineQuantity,
	formatMark,
	formatMealDetails,
	formatMoved,
	formatMovedTo,
	formatNeeds,
	formatNewRecipe,
	formatNextTimer,
	formatOffline,
	formatOption,
	formatPlanCaption,
	formatPlannedAmount,
	formatPlannedFor,
	formatPlannedOn,
	formatPlannedStay,
	formatProblems,
	formatQuantity,
	formatRange,
	formatRecipeMeta,
	formatResolvedFrom,
	formatServes,
	formatShown,
	formatShowRecipes,
	formatSources,
	formatStartTimer,
	formatStepCard,
	formatStepDetails,
	formatStepNumber,
	formatStepOf,
	formatStepSetup,
	formatStepState,
	formatSteps,
	formatStepUses,
	formatSummary,
	formatText,
	formatTiming,
	formatToBuyFor,
	formatTotalTime,
	formatUnknownRecipe,
	formatUse,
	formatWaitsFor,
	formatWeekStart,
	formatWelcome,
	trimDecimals,
} from "./format";
import type { GroceryLine } from "./grocery";
import type { CountSpec } from "./schema";

const clove: CountSpec = { label: "clove", per_piece: 4 };

function line(over: Partial<GroceryLine> = {}): GroceryLine {
	return {
		key: "k",
		name: "Thing",
		unit: "g",
		amount: null,
		aside: [],
		toTaste: false,
		optional: false,
		sources: [],
		extra: false,
		pending: false,
		customQuantities: [],
		...over,
	};
}

describe("format", () => {
	it("trims decimals", () => {
		expect(trimDecimals(1.5, 2)).toBe("1.5");
		expect(trimDecimals(2, 2)).toBe("2");
		expect(trimDecimals(0.333, 2)).toBe("0.33");
		expect(trimDecimals(100, 0)).toBe("100");
		expect(trimDecimals(10.04, 1)).toBe("10");
	});

	it("writes a recipe quantity in the authored unit", () => {
		expect(formatQuantity(200, "g", undefined)).toBe("200 g");
		expect(formatQuantity(0.5, "cup", undefined)).toBe("0.5 cup");
		expect(formatQuantity(2, "tbsp", undefined)).toBe("2 tbsp");
		expect(formatQuantity(1.333, "kg", undefined)).toBe("1.33 kg");
		expect(formatQuantity(4, "pcs", undefined)).toBe("4");
		expect(formatQuantity(1, "pcs", clove)).toBe("1 clove");
		expect(formatQuantity(3, "pcs", clove)).toBe("3 cloves");
	});

	it("rescales a recipe line with the servings; to taste never scales", () => {
		const data = fixtureData([
			recipeFile("r", 2, [
				{ ingredient: "garlic", amount: 3, unit: "cloves" },
				{ ingredient: "garlic", amount: 10, unit: "g" },
				{ ingredient: "olive_oil", amount: 2, unit: "tbsp" },
				{ ingredient: "egg", amount: 2 },
				{ ingredient: "onion", amount: 1, unit: "pcs" },
				{ ingredient: "salt" },
			]),
		]);
		const lines = data.recipeById.get("r")?.lines ?? [];
		const at = (servings: number) => lines.map((l) => formatLineAmount(l, servings, 2));
		expect(at(2)).toEqual(["3 cloves", "10 g", "2 tbsp", "2", "1", "to taste"]);
		expect(at(3)).toEqual(["4.5 cloves", "15 g", "3 tbsp", "3", "1.5", "to taste"]);
		expect(at(1)).toEqual(["1.5 cloves", "5 g", "1 tbsp", "1", "0.5", "to taste"]);
		const [garlic] = lines;
		expect(garlic && formatLineAmount(garlic, 2, 6)).toBe("1 clove");
	});

	it("rounds grocery amounts for the shop", () => {
		const cases: [number, Pick<GroceryLine, "unit" | "count">, string][] = [
			[2.5, { unit: "g" }, "2.5 g"],
			[2.54, { unit: "g" }, "2.5 g"],
			[249.6, { unit: "g" }, "250 g"],
			[999, { unit: "g" }, "999 g"],
			[999.6, { unit: "g" }, "1 kg"],
			[999.5, { unit: "ml" }, "1 l"],
			[9.96, { unit: "g" }, "10 g"],
			[0.04, { unit: "g" }, "0.1 g"],
			[1000, { unit: "g" }, "1 kg"],
			[1500, { unit: "g" }, "1.5 kg"],
			[1234, { unit: "g" }, "1.23 kg"],
			[1250, { unit: "g" }, "1.25 kg"],
			[500, { unit: "ml" }, "500 ml"],
			[1200, { unit: "ml" }, "1.2 l"],
			[1.3, { unit: "pcs" }, "2"],
			[1.2, { unit: "pcs" }, "2"],
			[2.0000001, { unit: "pcs" }, "2"],
			[4, { unit: "pcs" }, "4"],
			[1, { unit: "pcs", count: { label: "can", per_piece: 400 } }, "1 can"],
			[2, { unit: "pcs", count: { label: "can", per_piece: 400 } }, "2 cans"],
			[2.2, { unit: "pcs", count: clove }, "3 cloves"],
			[0.5, { unit: "pcs", count: { label: "can", per_piece: 400 } }, "1 can"],
			// Grams stay grams even when the ingredient has a piece spec.
			[12, { unit: "g", count: clove }, "12 g"],
		];
		for (const [amount, of, want] of cases)
			expect(formatGroceryAmount(amount, of), want).toBe(want);
	});

	it("joins a line's amount, custom quantities, to taste and optional", () => {
		expect(formatLineQuantity(line({ amount: 5, toTaste: true }))).toBe("5 g + to taste");
		expect(formatLineQuantity(line({ toTaste: true, optional: true }))).toBe("to taste (optional)");
		expect(formatLineQuantity(line({ amount: 100, optional: true }))).toBe("100 g (optional)");
		expect(formatLineQuantity(line({ customQuantities: ["1 loaf", "2 rolls"] }))).toBe(
			"1 loaf + 2 rolls",
		);
		expect(formatLineQuantity(line({ amount: 500, customQuantities: ["1 bag"] }))).toBe(
			"500 g + 1 bag",
		);
		expect(formatLineQuantity(line())).toBe("");
		// Beside the total: what doesn't convert, in its own unit.
		expect(
			formatLineQuantity(
				line({
					amount: 250,
					aside: [
						{ unit: "pcs", amount: 1.2 },
						{ unit: "tbsp", amount: 1.5 },
						{ unit: "ball", amount: 0.5 },
						{ unit: "g", amount: 1500 },
					],
				}),
			),
		).toBe("250 g + 2 + 1.5 tbsp + 1 ball + 1.5 kg");
		expect(formatLineQuantity(line({ count: clove, aside: [{ unit: "pcs", amount: 3 }] }))).toBe(
			"3 cloves",
		);
	});

	it("says what a line is for", () => {
		expect(formatSources(line({ sources: ["Carbonara", "Lentil Dal"] }))).toBe(
			"Carbonara, Lentil Dal",
		);
		expect(formatSources(line({ extra: true }))).toBe("extra");
		expect(formatSources(line({ sources: ["Lentil Dal"], extra: true }))).toBe("Lentil Dal, extra");
		expect(formatSources(line())).toBe("");
	});

	it("exports the list as text", () => {
		expect(formatText([])).toBe("No meals selected yet.");
		const list = [
			{ name: "Produce", lines: [line({ amount: 1500 }), line({ name: "Salt", toTaste: true })] },
			{ name: "Other", lines: [line({ name: "Candles", unit: null })] },
		];
		expect(formatText(list)).toBe("Produce\n- Thing: 1.5 kg\n- Salt: to taste\n\nOther\n- Candles");
	});

	it("summarises the list", () => {
		expect(formatSummary(3, 12, "Today – Sat 31", 5)).toBe(
			"3 of 12 left to buy · Today – Sat 31 · 5 meals",
		);
		expect(formatSummary(0, 1, "Today", 1)).toBe("0 of 1 left to buy · Today · 1 meal");
	});

	it("writes recipe times", () => {
		expect(formatServes(4)).toBe("serves 4");
		expect(formatRecipeMeta({ totalTime: 25, cuisine: "Italian", servings: 2 })).toEqual([
			"25 min",
			"Italian",
			"serves 2",
		]);
		expect(formatRecipeMeta({ totalTime: null, servings: 1 })).toEqual(["serves 1"]);
		expect(formatTotalTime({ totalTime: 25 })).toBe("25 min");
		expect(formatTotalTime({ totalTime: null })).toBeNull();
		expect(formatTiming({ prepTime: 10, cookTime: 15 })).toBe("10 min prep + 15 min cook");
		expect(formatTiming({ prepTime: 10 })).toBe("10 min prep");
		expect(formatTiming({ cookTime: 15 })).toBe("15 min cook");
		expect(formatTiming({})).toBe("");
	});

	it("labels days and ranges", () => {
		const today = "2026-10-25"; // a Sunday
		const d = (n: number) => addDays(today, n);
		expect(formatDay(today, today)).toBe("Today");
		expect(formatDay(d(1), today)).toBe("Tomorrow");
		expect(formatDay(d(2), today)).toBe("Tue 27 Oct");
		expect(formatDay(d(7), today)).toBe("Sun 1 Nov");
		expect(formatDay(d(-1), today)).toBe("Sat 24 Oct");
		expect(formatDate(today)).toBe("Sun 25 Oct");
		// Today is a Sunday: the only headings are above Mondays, and only the first is next week's.
		const headings = (from: string) =>
			[0, 1, 2, 7, 8, 9, 14, 15].map((n) => formatWeekStart(addDays(from, n), from));
		expect(headings(today)).toEqual([
			null,
			"next week",
			null,
			null,
			"week of 2 Nov",
			null,
			null,
			"week of 9 Nov",
		]);
		// On a Monday, next week is seven days away.
		const monday = headings(d(1));
		expect(monday).toEqual([null, null, null, "next week", null, null, "week of 9 Nov", null]);

		expect(formatDayInline(today, today)).toBe("today");
		expect(formatDayInline(d(1), today)).toBe("tomorrow");
		expect(formatDayInline(d(2), today)).toBe("Tue 27 Oct");

		expect(formatRange(today, today, today)).toBe("Today");
		expect(formatRange(today, d(1), today)).toBe("Today – Tomorrow");
		expect(formatRange(today, d(6), today)).toBe("Today – Sat 31");
		expect(formatRange(d(2), d(4), today)).toBe("Tue 27 – Thu 29");
		expect(formatRange(d(2), d(9), today)).toBe("Tue 27 Oct – Tue 3 Nov");
		expect(formatRange(today, d(87), today)).toBe("Today – Wed 20 Jan");
	});

	it("counts things, with the right noun", () => {
		expect(formatCount(1, "meal")).toBe("1 meal");
		expect(formatCount(0, "meal")).toBe("0 meals");
		expect(formatCount(2, "loaf", "loaves")).toBe("2 loaves");
		expect(formatShown(12, 25)).toBe("12 of 25");
		expect(formatFiltersButton(0)).toBe("Filters");
		expect(formatFiltersButton(2)).toBe("Filters · 2");
		expect(formatShowRecipes(12)).toBe("Show 12 recipes");
		expect(formatShowRecipes(1)).toBe("Show 1 recipe");
		expect(formatOption("Italian", 6)).toBe("Italian 6");
		expect(formatPlannedOn([], "2026-10-25")).toBe("");
		expect(formatPlannedOn(["2026-10-25"], "2026-10-25")).toBe("today");
		expect(formatPlannedOn(["2026-10-30", "2026-11-02"], "2026-10-25")).toBe("Fri 30 +1");
		expect(formatPlannedOn(["2026-11-30"], "2026-10-25")).toBe("Mon 30 Nov");
		expect(formatPlanCaption(8, 42, 50)).toBe("8 meals · 42 to buy");
		expect(formatPlanCaption(1, 0, 6)).toBe("1 meal · all bought");
		expect(formatPlanCaption(0, 0, 0)).toBe("0 meals");
		expect(formatToBuyFor(3, "Lasagna")).toBe("3 to buy for Lasagna");
		expect(formatToBuyFor(0, "Lasagna")).toBe("all bought for Lasagna");
		expect(formatNeeds(3, 14)).toBe("3 of 14 to buy");
		expect(formatNeeds(0, 14)).toBe("all bought");
		expect(formatResolvedFrom(1)).toBe("resolved from 1 meal");
		expect(formatLeft(40, 43)).toBe("40 / 43");
		expect(formatStepNumber(0)).toBe("1");
		expect(formatUnknownRecipe("ghost")).toBe("Unknown recipe (ghost)");
	});

	it("says what a step has beside its text", () => {
		const text = "Roast.";
		expect(formatStepDetails({ text })).toBe("");
		expect(
			formatStepDetails({
				text,
				oven: 200,
				preparation: "Potatoes",
				time: { minutes: 35, max_minutes: 40 },
				until: "golden",
			}),
		).toBe("Potatoes · oven 200 °C · 35–40 min · until golden");
		expect(formatStepDetails({ text, hold: 0 })).toBe("can't wait");
		expect(formatStepDetails({ text, until: "set", hold: 1440 })).toBe("until set · can wait 24 h");
		expect(formatStepDetails({ text, time: { minutes: 1.5 } })).toBe("1.5 min");
		expect(formatStepDetails({ text, time: { minutes: 240 } })).toBe("4 h");
		expect(formatStepDetails({ text, time: { minutes: 60, max_minutes: 90 } })).toBe("60–90 min");
		expect(formatStepDetails({ text, time: { minutes: 60, max_minutes: 120 } })).toBe("1–2 h");
		expect(
			formatEquipment([
				{ text, tools: ["pot"] },
				{ text, tools: ["baking_dish", "baking_dish"], oven: 180 },
				{ text, tools: ["baking_dish"], oven: 180 },
			]),
		).toBe("oven 180 °C, pot, 2 baking dishes");
		expect(formatEquipment([{ text }])).toBe("");
	});

	it("words the toasts", () => {
		const today = "2026-10-25";
		expect(formatAddedTo(today, today)).toBe("Added to today");
		expect(formatAddedTo(addDays(today, 1), today)).toBe("Added to tomorrow");
		expect(formatAddedTo(addDays(today, 1), today, 5)).toBe("Added to tomorrow · serves 5");
		expect(formatMovedTo(addDays(today, 6), today)).toBe("Moved to Sat 31 Oct");
	});

	it("lists an extra by name and what was asked for", () => {
		const { dictionary } = fixtureData([recipeFile("r", 1, [{ ingredient: "salt" }])]);
		expect(formatExtra({ kind: "catalog", key: "milk", amount: 1, unit: "l" }, dictionary)).toEqual(
			{
				name: "Milk",
				quantity: "1 l",
			},
		);
		expect(formatExtra({ kind: "catalog", key: "egg", amount: 6 }, dictionary)).toEqual({
			name: "Egg",
			quantity: "6",
		});
		expect(formatExtra({ kind: "catalog", key: "salt" }, dictionary)).toEqual({
			name: "Salt",
			quantity: "",
		});
		expect(formatExtra({ kind: "catalog", key: "gone" }, dictionary)).toEqual({
			name: "gone",
			quantity: "",
		});
		expect(
			formatExtra({ kind: "custom", name: "Toilet paper", quantity: "1 pack" }, dictionary),
		).toEqual({
			name: "Toilet paper",
			quantity: "1 pack",
		});
		expect(formatExtra({ kind: "custom", name: "Candles", quantity: null }, dictionary)).toEqual({
			name: "Candles",
			quantity: "",
		});
	});

	it("describes a planned meal and its changed lines", () => {
		const { dictionary } = fixtureData([recipeFile("r", 1, [{ ingredient: "salt" }])]);
		const details = (meal: Parameters<typeof formatMealDetails>[0]) =>
			formatMealDetails(meal, dictionary);
		expect(details({ id: "m", recipe: "dal" })).toEqual([]);
		expect(details({ id: "m", recipe: "dal", servings: 6 })).toEqual(["serves 6"]);
		expect(details({ id: "m", recipe: "dal", changes: [{ kind: "skip", key: "salt" }] })).toEqual([
			"changed",
		]);
		expect(
			details({ id: "m", recipe: "dal", servings: 6, changes: [{ kind: "skip", key: "salt" }] }),
		).toEqual(["serves 6", "changed"]);
		expect(details({ id: "m", recipe: "dal", changes: [] })).toEqual([]);
		// An extra on a day: how much, and "plan only" when it is not to be bought.
		expect(
			details({ id: "m", item: { kind: "custom", name: "Leftover pizza", quantity: null } }),
		).toEqual(["plan only"]);
		expect(
			details({
				id: "m",
				item: { kind: "custom", name: "Frozen pizza", quantity: "2 boxes" },
				buy: true,
			}),
		).toEqual(["2 boxes"]);
		expect(
			details({
				id: "m",
				item: { kind: "catalog", key: "salmon", amount: 2, unit: "fillets" },
				buy: true,
			}),
		).toEqual(["2 fillets"]);
		expect(details({ id: "m", item: { kind: "catalog", key: "milk" } })).toEqual(["plan only"]);
		expect(details({ id: "m", item: { kind: "catalog", key: "milk" }, buy: true })).toEqual([]);

		const base = {
			key: "onion",
			name: "Onion",
			amount: 1,
			unit: "pcs",
			optional: false,
			perServing: 75,
		} as const;
		expect(formatLineChange(base)).toBeNull();
		expect(formatLineChange({ ...base, change: "set" })).toBe("changed");
		expect(formatLineChange({ ...base, change: "add" })).toBe("added");
		expect(
			formatLineChange({ ...base, change: "swap", instead: { key: "scallion", name: "Scallion" } }),
		).toBe("instead of Scallion");
		expect(formatPlannedAmount(base, 4, 2)).toBe("2");
		const typed = {
			...base,
			key: "custom:shallots",
			name: "Shallots",
			amount: null,
			unit: null,
			perServing: null,
		};
		expect(formatPlannedAmount({ ...typed, free: { quantity: "1 bunch" } }, 4, 2)).toBe("1 bunch");
		expect(formatPlannedAmount({ ...typed, free: { quantity: null } }, 4, 2)).toBe("");
		expect(formatPlannedFor("2026-10-26", "2026-10-25")).toBe("As planned for tomorrow");
		expect(formatPlannedFor("2026-10-28", "2026-10-25")).toBe("As planned for Wed 28 Oct");
		expect(formatAmountInput(1.5)).toBe("1.5");
		expect(formatAmountInput(0.333)).toBe("0.33");
		expect(formatAmountInput(null)).toBe("");
	});
});

it("says how many changes wait for a connection", () => {
	expect(formatOffline(0)).toBe("offline");
	expect(formatOffline(2)).toBe("offline · 2 to send");
});

it("formatMark says whose a recipe is and who changed it last", () => {
	const mark = {
		kind: "version",
		version: 2,
		shared: true,
		by: "Ada",
		date: "2027-01-11",
	} as const;
	const said = (more: object, today = "2027-01-12") => formatMark({ ...mark, ...more }, today);
	expect(said({})).toEqual({ title: "Your version", detail: "changed by Ada · Mon 11 Jan" });
	expect(said({}, "2028-01-01").detail).toBe("changed by Ada · Mon 11 Jan 2027");
	expect(said({ kind: "new", version: 1 })).toEqual({
		title: "Your recipe",
		detail: "added by Ada · Mon 11 Jan",
	});
	expect(said({ kind: "new" }).detail).toMatch(/^changed by/);
	expect(said({ kind: "hidden" }).title).toBe("Deleted from your recipes");
	// Kept by a phone from a server that didn't say.
	expect(said({ by: undefined, date: undefined }).detail).toBe("");
});

describe("cooking", () => {
	const min = 60_000;
	it("a timer counts down, and then says how long ago it was done", () => {
		expect(formatClock(4 * min + 9_100)).toBe("4:10");
		expect(formatClock(90 * min)).toBe("1:30:00");
		expect(formatClock(0)).toBe("0:00");
		expect(formatClock(-500)).toBe("0:00");
		expect(formatClock(-65_000)).toBe("+1:05");
		expect(formatStartTimer(18)).toBe("Start 18:00");
	});

	const step = (state: StepNow["state"]): StepNow => ({
		number: 1,
		step: { text: "x", time: { minutes: 5 } },
		name: "x",
		state,
		waitsFor: [],
	});

	it("other screens show the dish, how far it is and the timer that is first", () => {
		const timers = [
			{ name: "Broth", ends: 10 * min },
			{ name: "Rice", ends: 5 * min },
		];
		const view = { recipe: { title: "Risotto" }, steps: [step("done"), step("ready")] };
		const at = (gettingOut: boolean) =>
			formatCookingAt({ ...view, gettingOut } as unknown as Parameters<typeof formatCookingAt>[0]);
		expect(at(true)).toBe("Risotto · getting ready");
		expect(at(false)).toBe("Risotto · 1 of 2 done");
		expect(formatNextTimer([], 0)).toBeNull();
		expect(formatNextTimer(timers, min)).toEqual({ name: "Rice", left: "4:00 left" });
		expect(formatNextTimer(timers, 6 * min)).toEqual({ name: "Rice", left: "is done" });
	});

	it("a step in the tree says how it is", () => {
		expect(formatWaitsFor(["Simmer", "Warm the milk"])).toBe("Waits for: Simmer, Warm the milk");
		expect(formatStepState(step("done"), 0)).toBe("✓");
		expect(formatStepState(step("ready"), 0)).toBe("Ready · 5 min");
		expect(formatStepState(step("waits"), 0)).toBe("5 min");
		const timer = { name: "Rice", ends: 4 * min };
		expect(formatStepState({ ...step("going"), timer }, 0)).toBe("4:00");
		expect(formatStepCard(7, { text: "x", time: { minutes: 3 }, tools: ["saucepan"] })).toBe(
			"Step 7 · 3 min · saucepan",
		);
	});

	it("a step says where it is and what it takes", () => {
		expect(formatStepOf(3, 12, "Ragù")).toBe("Step 3 of 12 · Ragù");
		expect(formatStepOf(1, 2)).toBe("Step 1 of 2");
		expect(
			formatStepSetup({
				text: "Bake.",
				oven: 180,
				time: { minutes: 35, max_minutes: 40 },
				tools: ["baking_dish"],
			}),
		).toBe("oven 180 °C · 35–40 min · baking dish");
		expect(formatStepSetup({ text: "Mix." })).toBe("");
	});
});

it("says which of the deleted recipes stay planned", () => {
	const dal = { title: "Dal", dates: ["2025-10-27", "2025-10-30"] };
	expect(formatPlannedStay([], "2025-10-27")).toBe("");
	expect(formatPlannedStay([dal], "2025-10-27")).toBe(
		"Dal is planned today +1: it stays there, with its shopping.",
	);
	expect(formatPlannedStay([dal, dal], "2025-10-27")).toContain("2 of them are planned");
});

it("says what a reset took and what it left", () => {
	expect(formatDropped(1)).toContain("1 change made on this phone before it heard of that was");
	expect(formatDropped(3)).toContain("3 changes made on this phone before it heard of that were");
	expect(formatKept({ cooked: 64, bought: 1 })).toBe("Kept: 64 meals cooked and 1 thing bought.");
	expect(formatKept(null)).toBe("Kept: the meals you cooked and the things you bought.");
});

it("welcomes someone to a new household, and says when a phone changed to another", () => {
	expect(formatWelcome("Mill Street", "Eve")).toBe("Welcome to Mill Street, Eve.");
	expect(formatWelcome(null, undefined)).toBe("Welcome to menu.lock.");
	expect(formatMoved("Mill Street")).toContain("now in Mill Street.");
	expect(formatMoved(null)).toContain("now in another household.");
});

describe("the form that edits a recipe", () => {
	it("says what a step takes and uses", () => {
		const { dictionary } = fixtureData([recipeFile("r", 1, [{ ingredient: "egg" }])]);
		const uses = [{ ingredient: "egg", note: "yolks" }, { ingredient: "gone" }];
		const time = { minutes: 9, max_minutes: 11, hands_off: true as const };
		expect(formatStepUses({ text: "Boil.", time, uses }, dictionary)).toBe(
			"9–11 min, hands-off · Egg, gone",
		);
		expect(formatStepUses({ text: "Eat." }, dictionary)).toBe("");
		expect(formatUse({ ingredient: "egg" })).toBe("");
		expect(formatUse({ ingredient: "egg", share: 0.33, note: "yolks" })).toBe("yolks, 33%");
	});
	it("says what is kept for cooking mode", () => {
		expect(
			formatKeptDetails({
				preparation: "Pasta",
				tools: ["pot", "bowl", "bowl"],
				oven: 180,
				timer: "Pasta",
				until: "al dente",
				hold: 0,
			}),
		).toEqual([
			"part of: Pasta",
			"needs: pot, 2 bowls",
			"oven: 180 °C",
			"timer: Pasta",
			"until: al dente",
			"can't wait",
		]);
		expect(formatKeptDetails({})).toEqual([]);
	});
	it("says what would change, and what is wrong", () => {
		expect([[], [2], [2, 5], [2, 5, 7]].map(formatSteps)).toEqual([
			"",
			"step 2",
			"steps 2 and 5",
			"steps 2, 5 and 7",
		]);
		expect(formatFormChanges([])).toBe("Nothing changed yet");
		expect(formatFormChanges(["title A → B"])).toBe("1 change: title A → B");
		expect(formatFormChanges(["a", "b"])).toBe("2 changes: a; b");
		expect(formatNewRecipe(1, 3)).toBe("New recipe: 1 ingredient, 3 steps");
		expect(formatProblems(["No title"])).toBe("No title");
		expect(formatProblems(["No title", "x", "y"])).toBe("No title (and 2 more)");
	});

	it("says who likes a recipe", () => {
		expect(formatLikedBy(["Ada"])).toBe("Liked by Ada");
		expect(formatLikedBy(["Ada", "Bob"])).toBe("Liked by Ada and Bob");
		expect(formatLikedBy(["Ada", "Bob", "Zoe"])).toBe("Liked by Ada, Bob and Zoe");
		expect(formatHearts(["Ada", "Bob"])).toBe("Ada, Bob");
	});
});
