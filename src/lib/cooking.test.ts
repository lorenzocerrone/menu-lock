import { describe, expect, it } from "vitest";
import {
	type Cooking,
	type CookingView,
	isOver,
	isRinging,
	markStep,
	movedEnd,
	nowToDo,
	stepLines,
	timerName,
	viewCooking,
	withMarked,
	withoutTimer,
	withStep,
	withTimer,
} from "./cooking";
import { applyEdit, type Shared } from "./edits";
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
		const { steps } = view(EMPTY_PLAN, { ...cooking, step: 9, ahead: [12] });
		expect(steps.map(({ state }) => state)).toEqual(["done", "done"]);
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
		expect(name("Leave it to rest before cutting.")).toBe("Leave it to rest");
		expect(name("Toss them on a tray with the oil.")).toBe("Toss them on a tray");
		expect(name("Turn them.", "Bake.", "Turn them.")).toBe("Turn them (step 1)");
		expect(name("...")).toBe("(step 1)");
	});

	it("are one for two steps only when the recipe says so", () => {
		const time = { minutes: 20, timer: "Potatoes" };
		const steps = [{ text: "Roast.", time }, { text: "Turn." }, { text: "Roast again.", time }];
		expect([1, 2, 3].map((n) => timerName(steps, n))).toEqual(["Potatoes", "Turn", "Potatoes"]);
	});
});

describe("steps", () => {
	const step = (text: string, preparation?: string, timer?: string, hands_off = false) => ({
		text,
		...(preparation ? { preparation } : {}),
		time: { minutes: 5, ...(timer ? { timer } : {}), ...(hands_off ? { hands_off } : {}) },
	});
	const dish = fixtureData([
		recipeFile("lasagna", 4, [{ ingredient: "salt" }], {
			steps: [
				step("Fry.", "Ragù"),
				step("Simmer.", "Ragù", "Ragù", true),
				step("Warm the milk.", "Béchamel"),
				step("Whisk.", "Béchamel"),
				step("Layer."),
				step("Bake.", undefined, "Oven"),
				step("Turn."),
				step("Bake again.", undefined, "Oven"),
			],
		}),
	]);
	const base: Cooking = {
		id: "c",
		date: "2026-12-29",
		recipe: "lasagna",
		servings: 4,
		step: 1,
		timers: [],
	};
	const see = (cooking: Cooking) => viewCooking(cooking, [], dish) as CookingView;
	const states = (cooking: Cooking) =>
		see(cooking)
			.steps.map(({ state }) => state[0])
			.join("");
	const mark = (cooking: Cooking, number: number, done: boolean) =>
		markStep(cooking, see(cooking), number, done).reduce(
			(shared, edit) => applyEdit(shared, edit),
			{ plan: EMPTY_PLAN, ticks: NO_TICKS, purchases: [], cooking } as Shared,
		).cooking as Cooking;

	it("can be done once those they need are", () => {
		expect(states(base)).toBe("rwrwwwww");
		expect(see(base).steps[4]?.waitsFor).toEqual(["Simmer", "Whisk"]);
		const milk = mark(base, 3, true);
		expect(milk).toEqual({ ...base, ahead: [3] });
		expect(states(milk)).toBe("rwdrwwww");
		const both = mark(mark(milk, 1, true), 2, true);
		expect(both).toEqual({ ...base, step: 4 }); // nothing is ahead of it any more
		expect(states(mark(both, 4, true))).toBe("ddddrwww");
		expect(markStep(both, see(both), 6, true)).toEqual([]);
	});

	it("done takes their timer away, and not done those that needed them", () => {
		const going = { ...base, step: 2, ahead: [3, 4], timers: [{ name: "Ragù", ends: 9 }] };
		expect(states(going)).toBe("dgddwwww");
		const all = mark(going, 2, true);
		expect(all).toEqual({ ...base, step: 5 });
		expect(mark(mark(all, 5, true), 3, false)).toEqual({ ...base, step: 3 });
		expect(mark(all, 1, false)).toEqual({ ...base, step: 1, ahead: [3, 4] });
	});

	it("aren't done while their timer runs, also when an older app moved on", () => {
		const moved = { ...base, step: 3, timers: [{ name: "Ragù", ends: 9 }] };
		expect(states(moved)).toBe("dgrwwwww");
		expect(mark(moved, 2, true)).toEqual({ ...base, step: 3 });
	});

	it("that share a timer have it one after the other, and others are of no step", () => {
		const timers = [
			{ name: "Oven", ends: 9 },
			{ name: "Eggs", ends: 9 },
		];
		expect(states({ ...base, step: 6, timers })).toBe("dddddgww");
		expect(states({ ...base, step: 8, timers })).toBe("dddddddg");
		expect(see({ ...base, step: 6, timers }).timers).toEqual([timers[1]]);
	});

	it("come with the most urgent first", () => {
		const at = (ends: number) =>
			nowToDo(see({ ...base, step: 2, timers: [{ name: "Ragù", ends }] }).steps, 100).map(
				({ number }) => number,
			);
		expect(at(200)).toEqual([3, 2]); // simmering needs no hands
		expect(at(50)).toEqual([2, 3]); // it is done
	});

	it("survive whatever is stored", () => {
		const odd = { ...base, step: 1e9 };
		expect(withMarked(odd, 1, false).ahead).toHaveLength(998);
		expect(withMarked({ ...base, step: 0 }, 3, true)).toEqual({ ...base, ahead: [3] });
		expect(withMarked(base, 2, false)).toBe(base);
		expect(withStep({ ...base, ahead: [3, 5] }, 4)).toEqual({ ...base, step: 4, ahead: [5] });
	});
});
