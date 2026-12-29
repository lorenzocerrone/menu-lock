import { describe, expect, it } from "vitest";
import {
	type Cooking,
	isOver,
	isRinging,
	movedEnd,
	stepLines,
	timerName,
	viewCooking,
	waitsFor,
	withoutTimer,
	withTimer,
} from "./cooking";
import { fixtureData, recipeFile } from "./fixtures";
import { formatStepAmount } from "./format";
import { settle } from "./household";
import { EMPTY_PLAN, type MealChange, type Plan } from "./plan";
import { NO_TICKS } from "./ticks";

const DAY = "2026-12-29";
const MIN = 60_000;
const cooking: Cooking = {
	id: "c",
	date: DAY,
	recipe: "soup",
	meal: "m",
	servings: 4,
	step: 1,
	timers: [],
};
const data = fixtureData([
	recipeFile(
		"soup",
		2,
		[
			{ ingredient: "onion", amount: 2, note: "chopped" },
			{ ingredient: "milk", amount: 400, unit: "ml" },
			{ ingredient: "salt" },
		],
		{
			steps: [
				{
					text: "Fry.",
					uses: [
						{ ingredient: "onion" },
						{ ingredient: "milk", share: 0.25, note: "cold" },
						{ ingredient: "salt" },
					],
				},
				"Serve.",
			],
		},
	),
]);
const planned = (...changes: MealChange[]): Plan => ({
	...EMPTY_PLAN,
	dates: { [DAY]: [{ id: "m", recipe: "soup", changes }] },
});
const view = (plan: Plan, of = cooking) => {
	const found = viewCooking(of, [EMPTY_PLAN, plan], data);
	if (!found) throw new Error("no view");
	return found;
};
/** What the first step says it uses, as on the screen. */
const uses = (plan: Plan) => {
	const shown = view(plan);
	const [step] = shown.recipe.steps;
	return stepLines(step ?? { text: "" }, shown).map((used) => {
		const about = used.leftOut ? "left out" : formatStepAmount(used, cooking.servings, 2);
		return `${used.line.name}, ${used.note ?? ""}: ${about}`;
	});
};

describe("a step's ingredients", () => {
	it("are for the servings being cooked, with a share of what is split", () => {
		expect(uses(EMPTY_PLAN)).toEqual([
			"Onion, chopped: 4",
			"Milk, cold: 200 ml",
			"Salt, : to taste",
		]);
	});

	it("are the planned meal's: swapped, left out, or typed", () => {
		expect(
			uses(
				planned(
					{ kind: "swap", key: "onion", for: "scallion" },
					{ kind: "skip", key: "salt" },
					{ kind: "swapFree", key: "milk", name: "Oat milk", quantity: "a carton" },
					{ kind: "add", key: "lemon", amount: 1 },
				),
			),
		).toEqual(["Scallion, chopped: 4", "Oat milk, cold: part of a carton", "Salt, : left out"]);
	});
});

describe("what is being cooked", () => {
	it("stays within the recipe when that got shorter, and is unknown without one", () => {
		expect(view(EMPTY_PLAN, { ...cooking, step: 9 }).step).toBe(2);
		expect(viewCooking({ ...cooking, recipe: "cake" }, [], data)).toBeNull();
	});

	it("ends by itself after the next day", () => {
		expect(isOver(cooking, "2026-12-30")).toBe(false);
		expect(isOver(cooking, "2026-12-31")).toBe(true);
		const shared = { plan: EMPTY_PLAN, ticks: NO_TICKS, purchases: [], cooking };
		expect(settle(shared, "2026-12-30", data)).toBe(shared);
		expect(settle(shared, "2026-12-31", data).cooking).toBeUndefined();
	});
});

describe("timers", () => {
	const rice = { name: "Rice", ends: 10 * MIN };

	it("have one per name, in the order they were started, and not too many", () => {
		const two = withTimer(withTimer(cooking, rice), { name: "Broth", ends: 1 });
		const later = withTimer(two, { name: "Rice", ends: 2 });
		expect(later.timers).toEqual([
			{ name: "Rice", ends: 2 },
			{ name: "Broth", ends: 1 },
		]);
		expect(withTimer(two, rice)).toBe(two);
		expect(withoutTimer(two, "Rice").timers.map((t) => t.name)).toEqual(["Broth"]);
		expect(withoutTimer(two, "Oven")).toBe(two);
		let many = cooking;
		for (let i = 0; i < 30; i++) many = withTimer(many, { name: `${i}`, ends: 1 });
		expect(many.timers).toHaveLength(20);
		expect(many.timers.at(-1)?.name).toBe("29");
	});

	it("move by a minute, never to before now, and go on from now when done", () => {
		expect(movedEnd(rice, 1, 0)).toBe(11 * MIN);
		expect(movedEnd(rice, -1, 9.5 * MIN)).toBe(9.5 * MIN);
		expect(movedEnd(rice, 1, 15 * MIN)).toBe(16 * MIN);
	});

	it("ring when done, but not for ever", () => {
		expect(isRinging([rice], 9 * MIN)).toBe(false);
		expect(isRinging([rice], 10 * MIN)).toBe(true);
		expect(isRinging([rice], 21 * MIN)).toBe(false);
	});

	it("are called what the recipe says, or what the step is in its first words", () => {
		const name = (...texts: string[]) =>
			timerName(
				texts.map((text) => ({ text })),
				1,
			);
		expect(timerName([{ text: "Bake.", time: { minutes: 5, timer: "Cake" } }], 1)).toBe("Cake");
		expect(name("Warm the milk.")).toBe("Warm the milk");
		expect(name("Finely chop the onion, carrot and celery.")).toBe("Finely chop the onion");
		expect(name("Whisk in the warm milk a little at a time, then season.")).toBe(
			"Whisk in the warm milk",
		);
		expect(name("Crisp the guanciale in a dry pan.")).toBe("Crisp the guanciale");
		expect(name("Toss them on a tray with the oil.")).toBe("Toss them on a tray");
		expect(name("Turn them.", "Bake.", "Turn them.")).toBe("Turn them (step 1)");
		expect(name("...")).toBe("(step 1)");
	});

	it("are one for two steps only when the recipe says so", () => {
		const time = { minutes: 20, timer: "Potatoes" };
		const steps = [{ text: "Roast.", time }, { text: "Turn." }, { text: "Roast again.", time }];
		expect([1, 2, 3].map((n) => timerName(steps, n))).toEqual(["Potatoes", "Turn", "Potatoes"]);
	});

	it("wait for those still running of the steps they need", () => {
		const step = (preparation: string, timer: string) => ({
			text: "x",
			preparation,
			time: { minutes: 5, timer },
		});
		const steps = [step("Ragù", "Ragù"), step("Béchamel", "Milk"), step("Béchamel", "Roux")];
		const timers = [
			{ name: "Ragù", ends: 90 * MIN },
			{ name: "Milk", ends: 5 * MIN },
			{ name: "Eggs", ends: 90 * MIN }, // of no step
		];
		const names = (number: number, now: number) =>
			waitsFor([...steps, { text: "Layer." }], number, timers, now).map(({ name }) => name);
		expect(names(2, 0)).toEqual([]);
		expect(names(3, 0)).toEqual(["Milk"]);
		expect(names(3, 5 * MIN)).toEqual([]);
		expect(names(4, 0)).toEqual(["Ragù", "Milk"]);
	});
});
