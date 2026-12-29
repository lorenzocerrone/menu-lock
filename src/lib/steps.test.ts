import { describe, expect, it } from "vitest";
import { loadData } from "./data";
import { DICTIONARY, recipeFile } from "./fixtures";
import { neededFor, toolsOf, treeOf, writtenStep } from "./steps";

const INGREDIENTS = [{ ingredient: "milk", amount: 1, unit: "l" }, { ingredient: "flour" }];
const load = (steps: unknown[]) =>
	loadData(DICTIONARY, [recipeFile("x", 2, INGREDIENTS, { steps })]);
const problemsOf = (...steps: unknown[]) => load(steps).problems;
const uses = (ingredient: string, share?: number) => ({
	text: "Mix.",
	uses: [share === undefined ? { ingredient } : { ingredient, share }],
});

describe("steps", () => {
	it("are plain text, or text with details", () => {
		const roast = {
			text: "Roast.",
			uses: [{ ingredient: "milk", share: 0.5, note: "cold" }],
			tools: ["baking_dish"],
			oven: 200,
			preparation: "Roast",
			time: { minutes: 35, max_minutes: 40, hands_off: true, timer: "Roast" },
			until: "golden",
			hold: 20,
		};
		const { data, problems } = load(["Mix.", roast]);
		expect(problems).toEqual([]);
		const steps = data?.recipeById.get("x")?.steps ?? [];
		expect(steps).toEqual([{ text: "Mix." }, roast]);
		expect(steps.map(writtenStep)).toEqual(["Mix.", roast]);
	});

	it("use only the recipe's ingredients, each once in a step", () => {
		expect(problemsOf(uses("egg"))).toEqual([
			'data/recipes/x.json, step 1: "egg" is not among the recipe\'s ingredients',
		]);
		const twice = { text: "Mix.", uses: [{ ingredient: "milk" }, { ingredient: "milk" }] };
		expect(problemsOf(twice)).toEqual(['data/recipes/x.json, step 1: "milk" is there twice']);
	});

	it("can use all of something again, but no more than there is of it", () => {
		// Heated, then added in parts.
		expect(problemsOf(uses("milk"), uses("milk"), uses("milk", 0.5), uses("milk", 0.5))).toEqual(
			[],
		);
		expect(problemsOf(uses("milk", 0.34), uses("milk", 0.33), uses("milk", 0.34))).toEqual([]);
		expect(problemsOf(uses("milk", 0.5))).toEqual([]);
		expect(problemsOf(uses("milk", 0.5), uses("milk", 0.6), uses("milk", 0.1))).toEqual([
			'data/recipes/x.json, step 2: the shares of "milk" add up to more than all of it',
		]);
	});

	it("take longer at most than at least", () => {
		expect(problemsOf({ text: "Fry.", time: { minutes: 5, max_minutes: 5 } })).toEqual([
			'data/recipes/x.json, step 1: "max_minutes" must be more than "minutes"',
		]);
		expect(problemsOf({ text: "Fry.", time: { timer: "Egg" } })[0]).toMatch(
			/step 1, time, minutes: /,
		);
	});

	it("say what is wrong with a detail", () => {
		expect(problemsOf("Mix.", { text: "Fry.", min: 5 })).toEqual([
			'data/recipes/x.json: step 2: unknown field "min"',
		]);
		expect(problemsOf({ text: "Fry.", tools: ["wok"] })[0]).toMatch(/step 1, tools, 0: .*"pan"/);
		expect(problemsOf(uses("milk", 2))[0]).toMatch(/step 1, uses, 0, share: /);
	});
});

it("toolsOf counts what is in use at the same time", () => {
	expect([
		...toolsOf([
			{ text: "Whisk.", tools: ["bowl"] },
			{ text: "Fold.", tools: ["bowl", "bowl", "mixer"] },
			{ text: "Chill.", tools: ["bowl"] },
			{ text: "Eat." },
		]),
	]).toEqual([
		["bowl", 2],
		["mixer", 1],
	]);
});

it("a step needs those before it of its preparation, and those of none", () => {
	const steps = ["Ragù", "Ragù", "Béchamel", "Béchamel", undefined, "Salad"].map((preparation) =>
		preparation ? { text: "x", preparation } : { text: "x" },
	);
	expect(steps.map((_, i) => neededFor(steps, i + 1))).toEqual([
		[],
		[1],
		[],
		[3],
		[1, 2, 3, 4], // layering: everything
		[5], // and what comes after waits for it
	]);
});

it("the tree has overlapping preparations side by side, and says what neededFor does", () => {
	const steps = [undefined, "Ragù", "Béchamel", "Ragù", undefined, undefined, "Salad"].map(
		(preparation) => (preparation ? { text: "x", preparation } : { text: "x" }),
	);
	const tree = treeOf(steps);
	expect(tree).toEqual([
		[{ steps: [1] }],
		[
			{ preparation: "Ragù", steps: [2, 4] },
			{ preparation: "Béchamel", steps: [3] },
		],
		[{ steps: [5, 6] }],
		[{ preparation: "Salad", steps: [7] }],
	]);
	expect(treeOf([])).toEqual([]);
	tree.forEach((lanes, i) => {
		const before = tree.slice(0, i).flatMap((stage) => stage.flatMap((lane) => lane.steps));
		for (const lane of lanes)
			lane.steps.forEach((number, k) => {
				const drawn = new Set([...before, ...lane.steps.slice(0, k)]);
				for (const need of neededFor(steps, number)) expect(drawn).toContain(need);
			});
	});
});
