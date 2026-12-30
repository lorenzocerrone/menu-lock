import { describe, expect, it } from "vitest";
import { DATA } from "../dataset";
import { fixtureData, recipeFile } from "./fixtures";
import { toWritten, writtenSchema } from "./recipeChanges";
import {
	addLine,
	changesBetween,
	EMPTY_STEP,
	flipUse,
	formatFormLine,
	isEmptyStep,
	move,
	type RecipeForm,
	readDraft,
	readForm,
	readTag,
	removeLine,
	startForm,
	stepsUsing,
	swapLine,
	unitsFor,
} from "./recipeForm";
import type { RawRecipe } from "./schema";

const steps = [
	{
		preparation: "Sauce",
		text: "Fry the garlic.",
		uses: [{ ingredient: "garlic", share: 0.5 }, { ingredient: "olive_oil" }],
		tools: ["pan"],
		time: { minutes: 5, max_minutes: 7, hands_off: true, timer: "Garlic" },
		until: "golden",
		hold: 0,
	},
	{ text: "Add the rest.", uses: [{ ingredient: "garlic", share: 0.5, note: "raw" }] },
	"Eat.",
];
const { dictionary, recipeById } = fixtureData([
	recipeFile(
		"pasta",
		4,
		[
			{ ingredient: "garlic", amount: 2, unit: "cloves", note: "sliced" },
			{ ingredient: "olive_oil", amount: 1 / 3, unit: "cup" },
			{ ingredient: "egg", amount: 4 },
			{ ingredient: "salt", optional: true },
		],
		{ steps, tags: ["quick"], prep_time: 10 },
	),
]);
const pasta = recipeById.get("pasta");
if (!pasta) throw new Error("no pasta");
const base: RawRecipe = toWritten(pasta);
const form = startForm(base);
const read = (more: Partial<RecipeForm>) => readForm({ ...form, ...more }, "pasta", dictionary);
const problems = (more: Partial<RecipeForm>) => read(more).problems.map(({ at }) => at);
const changes = (next: RecipeForm) =>
	changesBetween(base, readForm(next, "pasta", dictionary).recipe, dictionary);
const line = (more: object) => form.lines.with(0, { ...form.lines[0], ...more } as never);
const step = (more: object) => form.steps.with(0, { ...form.steps[0], ...more } as never);

describe("the form that edits a recipe", () => {
	it("gives back every recipe exactly as it was when nothing is typed", () => {
		for (const recipe of DATA.recipes) {
			const written = toWritten(recipe);
			const made = readForm(startForm(written), recipe.id, DATA.dictionary);
			expect(made.problems, recipe.id).toEqual([]);
			expect(JSON.stringify(writtenSchema.parse(made.recipe))).toBe(JSON.stringify(written));
			expect(changesBetween(written, made.recipe, DATA.dictionary), recipe.id).toEqual([]);
		}
	});

	it("reads what is typed, and says what changed", () => {
		const next = {
			...form,
			title: " Aglio e olio ",
			cookTime: "15",
			lines: line({ amount: "1,5", note: "" }),
			steps: step({ text: "Fry it.", minutes: "4", most: "" }),
		};
		expect(readForm(next, "pasta", dictionary)).toMatchObject({
			problems: [],
			recipe: {
				id: "pasta",
				title: "Aglio e olio",
				cook_time: 15,
				ingredients: [{ ingredient: "garlic", amount: 1.5, unit: "clove" }, {}, {}, {}],
				steps: [
					{ time: { minutes: 4, hands_off: true, timer: "Garlic" }, until: "golden" },
					{},
					"Eat.",
				],
			},
		});
		expect(changes(next)).toEqual([
			"title PASTA → Aglio e olio",
			"time 10 min prep → 10 min prep + 15 min cook",
			"Garlic 2 cloves → 1.5 cloves",
			"Garlic: sliced → no note",
			"step 1 changed",
		]);
	});

	it("keeps an amount it shows rounded, until another one is typed", () => {
		expect(form.lines[1]?.amount).toBe("0.33");
		expect(read({}).recipe.ingredients[1]?.amount).toBe(1 / 3);
	});

	it("an ingredient without an amount is to taste, and has no unit", () => {
		const { recipe } = read({ lines: line({ amount: " " }) });
		expect(recipe.ingredients[0]).toEqual({ ingredient: "garlic", note: "sliced" });
	});

	it("a step without minutes has no time at all", () => {
		const { recipe } = read({ steps: step({ minutes: "", most: "" }) });
		expect(recipe.steps[0]).not.toHaveProperty("time");
		expect(recipe.steps[0]).toHaveProperty("tools", ["pan"]);
	});

	it("says what is wrong, and where", () => {
		expect(problems({})).toEqual([]);
		expect(problems({ title: " ", author: "", servings: "0", prepTime: "1.5" })).toEqual([
			"title",
			"servings",
			"prepTime",
			"author",
		]);
		expect(problems({ servings: "100" })).toEqual(["servings"]);
		expect(problems({ lines: [], steps: [] })).toEqual(["lines", "steps"]);
		expect(problems({ lines: line({ amount: "a few" }) })).toEqual(["line 0"]);
		expect(problems({ lines: line({ key: "gone-k3f9" }) })).toEqual(["line 0"]);
		for (const wrong of [{ text: " " }, { minutes: "soon" }, { minutes: "" }, { most: "5" }])
			expect(problems({ steps: step(wrong) }), JSON.stringify(wrong)).toEqual(["step 0"]);
		expect(problems({ description: "x".repeat(20_000) })).toEqual([""]);
	});
});

describe("the ingredients of a form", () => {
	it("go from the steps too when they are removed, unless they are there twice", () => {
		expect(stepsUsing(form, "garlic")).toEqual([1, 2]);
		const without = removeLine(form, 0);
		expect(stepsUsing(without, "garlic")).toEqual([]);
		expect(readForm(without, "pasta", dictionary).problems).toEqual([]);
		const twice = addLine(form, "garlic", dictionary);
		expect(twice.lines.at(-1)).toMatchObject({ key: "garlic", amount: "", unit: "g" });
		expect(stepsUsing(removeLine(twice, 0), "garlic")).toEqual([1, 2]);
	});

	it("are replaced with as much of the other one, in the steps too", () => {
		const onion = swapLine(form, 0, "onion", dictionary);
		expect(onion.lines[0]).toMatchObject({
			key: "onion",
			amount: "2",
			unit: "pcs",
			note: "sliced",
		});
		expect(stepsUsing(onion, "garlic")).toEqual([]);
		expect(stepsUsing(onion, "onion")).toEqual([1, 2]);
		expect(onion.steps[0]?.uses[0]).toEqual({ ingredient: "onion", share: 0.5 });
		expect(changes(onion)).toEqual(["added Onion 2", "without Garlic", "steps 1, 2 changed"]);
		// To taste stays to taste.
		expect(swapLine(form, 3, "milk", dictionary).lines[3]).toMatchObject({
			amount: "",
			unit: "ml",
		});
	});

	it("show their amount, and offer the units that make sense", () => {
		const shown = form.lines.map((one) => formatFormLine(one, dictionary));
		expect(shown).toEqual(["2 cloves", "0.33 cup", "4", "to taste"]);
		const [garlic, , egg] = form.lines;
		if (!garlic || !egg) throw new Error("no lines");
		expect(formatFormLine({ ...garlic, amount: "a few" }, dictionary)).toBe("a few");
		expect(unitsFor(garlic, dictionary)).toEqual(["g", "kg", "clove"]);
		expect(unitsFor({ ...garlic, unit: "head" }, dictionary)).toContain("head");
		expect(unitsFor(egg, dictionary)).toEqual(["pcs"]);
	});
});

describe("the steps of a form", () => {
	it("keep how much of an ingredient they use when it is taken out and put back", () => {
		const [first] = form.steps;
		if (!first) throw new Error("no step");
		const without = flipUse(first, "garlic");
		expect(read({ steps: [without] }).recipe.steps[0]).toMatchObject({
			uses: [{ ingredient: "olive_oil" }],
		});
		expect(flipUse(without, "garlic")).toEqual(first);
		expect(flipUse(first, "egg").uses.at(-1)).toEqual({ ingredient: "egg" });
	});

	it("can be moved, but not out of the list", () => {
		expect(move(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
		expect(move(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
		expect(move(["a", "b"], 0, -1)).toEqual(["a", "b"]);
		expect(move(["a", "b"], 1, 1)).toEqual(["a", "b"]);
	});

	it("know a new one that was left empty", () => {
		expect(isEmptyStep({ ...EMPTY_STEP })).toBe(true);
		expect(isEmptyStep({ ...EMPTY_STEP, text: "Stir." })).toBe(false);
	});
});

it("a tag is lower case, once, and never the one that is worked out", () => {
	expect(readTag("  Sunday   Lunch ", [])).toBe("sunday lunch");
	expect(readTag("Quick", ["quick"])).toBe("");
	expect(readTag("Vegetarian", [])).toBe("");
});

it("a draft is read as it was kept, or not at all", () => {
	const draft = { version: 2, base, form: { ...form, steps: [...form.steps, EMPTY_STEP] } };
	expect(readDraft(JSON.parse(JSON.stringify(draft)))).toEqual(draft);
	expect(readDraft(null)).toBeNull();
	expect(readDraft({ ...draft, form: { title: "x" } })).toBeNull();
});
