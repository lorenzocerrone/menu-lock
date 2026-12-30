/**
 * The form that edits a recipe, or makes one (docs/ROADMAP.md, step R): the recipe as it is while someone types.
 * Every field is text and may be wrong for now; `readForm` makes the recipe of it, or says what is
 * wrong. What isn't shown in the form, or was left alone, comes back exactly as it was.
 */
import { z } from "zod";
import { carryOver } from "./changes";
import {
	buildDictionary,
	type Dictionary,
	lookup,
	makeLine,
	plainText,
	resolveRecipe,
} from "./data";
import { parseNumber } from "./extras";
import { formatAmountInput, formatLineAmount } from "./format";
import { capitalize } from "./grocery";
import { MAX_SERVINGS } from "./planCodec";
import {
	compareRecipes,
	MAX_RECIPE,
	type NewIngredient,
	newIngredientSchema,
	sameEntry,
	type WrittenRecipe,
} from "./recipeChanges";
import {
	type RawRecipe,
	type RawRecipeLine,
	recipeSchema,
	type StepDetails,
	stepDetailsSchema,
	stepUseSchema,
	VEGETARIAN_TAG,
} from "./schema";
import { writtenStep } from "./steps";
import { convertibleUnits } from "./units";

const lineSchema = z.object({
	/** The ingredient's. */
	key: z.string(),
	/** Empty: to taste. */
	amount: z.string(),
	/** What `amount` was rounded from: used for as long as it still says the same. */
	exact: z.number().optional(),
	/** "pcs" for pieces that have no name of their own. */
	unit: z.string(),
	note: z.string(),
	optional: z.boolean(),
});
export type FormLine = z.infer<typeof lineSchema>;

const details = stepDetailsSchema.shape;
const stepSchema = z.object({
	text: z.string(),
	minutes: z.string(),
	most: z.string(),
	handsOff: z.boolean(),
	/** `off`: taken out here. Kept, so that putting it back keeps how much of it and what. */
	uses: z.array(stepUseSchema.extend({ off: z.literal(true).optional() })),
	/** For cooking mode: shown, and cleared all at once. */
	kept: z.object({
		preparation: details.preparation,
		tools: details.tools,
		oven: details.oven,
		until: details.until,
		hold: details.hold,
		/** The name of its timer: goes with its minutes. */
		timer: z.string().optional(),
	}),
});
export type FormStep = z.infer<typeof stepSchema>;

const formSchema = z.object({
	title: z.string(),
	description: z.string(),
	servings: z.string(),
	prepTime: z.string(),
	cookTime: z.string(),
	cuisine: z.string(),
	author: z.string(),
	tags: z.array(z.string()),
	lines: z.array(lineSchema),
	steps: z.array(stepSchema),
	/** Ingredients that aren't there yet, saved with the recipe if it uses them. Older drafts have none. */
	made: z.array(newIngredientSchema).default([]),
});
export type RecipeForm = z.infer<typeof formSchema>;

/** A form being filled in, as the phone keeps it: also what it was made from; `null`: a new recipe. */
export type Draft = { version: number; base: RawRecipe | null; form: RecipeForm };
const draftSchema = z.object({
	version: z.number(),
	base: recipeSchema.nullable(),
	form: formSchema,
});

/** A draft as it was kept; `null` when it is none, or from another version of the form. */
export function readDraft(value: unknown): Draft | null {
	return draftSchema.safeParse(value).data ?? null;
}

const text = (value: string | number | undefined) => (value === undefined ? "" : String(value));

export function startForm(recipe: RawRecipe): RecipeForm {
	return {
		title: recipe.title,
		description: text(recipe.description),
		servings: text(recipe.servings),
		prepTime: text(recipe.prep_time),
		cookTime: text(recipe.cook_time),
		cuisine: text(recipe.cuisine),
		author: recipe.author,
		tags: recipe.tags ?? [],
		lines: recipe.ingredients.map(({ ingredient, amount, unit, note, optional }) => ({
			key: ingredient,
			amount: formatAmountInput(amount ?? null),
			...(amount === undefined ? {} : { exact: amount }),
			unit: unit ?? (amount === undefined ? "" : "pcs"),
			note: text(note),
			optional: optional ?? false,
		})),
		steps: recipe.steps.map((step) => {
			if (typeof step === "string") return { ...EMPTY_STEP, text: step };
			const { text: what, uses = [], time, ...kept } = step;
			return {
				text: what,
				minutes: formatAmountInput(time?.minutes ?? null),
				most: formatAmountInput(time?.max_minutes ?? null),
				handsOff: time?.hands_off ?? false,
				uses,
				kept: { ...kept, ...(time?.timer === undefined ? {} : { timer: time.timer }) },
			};
		}),
		made: [],
	};
}

/** For a recipe that isn't there yet, by whoever is typing. */
export const emptyForm = (author: string): RecipeForm => ({
	title: "",
	description: "",
	servings: "4",
	prepTime: "",
	cookTime: "",
	cuisine: "",
	author,
	tags: [],
	lines: [],
	steps: [],
	made: [],
});
/** Nothing was put in it, but maybe a name. */
export const isEmptyForm = (form: RecipeForm) =>
	JSON.stringify(form) === JSON.stringify(emptyForm(form.author));

export const EMPTY_STEP: FormStep = {
	text: "",
	minutes: "",
	most: "",
	handsOff: false,
	uses: [],
	kept: {},
};
/** Nothing was ever put in it. */
export const isEmptyStep = (step: FormStep) => JSON.stringify(step) === JSON.stringify(EMPTY_STEP);

/**
 * What is wrong, and with which field: its name, "line 2" or "step 3", from 0. `missing`: it isn't
 * there yet, which is no mistake in a new recipe.
 */
export type Problem = { at: string; text: string; missing?: true };

const nameOf = (dictionary: Dictionary, key: string) => dictionary.entries.get(key)?.name ?? key;

/** The dictionary with a form's new ingredients: what the form's screens read. */
export function withMade(dictionary: Dictionary, { made }: Pick<RecipeForm, "made">): Dictionary {
	if (made.length === 0) return dictionary;
	const added = made.map(({ key, ...entry }) => [key, entry] as const);
	return buildDictionary(Object.fromEntries([...dictionary.entries, ...added]));
}

/**
 * The recipe a form makes, with the new ingredients it uses; only to be saved when there are no
 * `problems`. `known`: the dictionary as it is, without them.
 */
export function readForm(
	form: RecipeForm,
	id: string,
	known: Dictionary,
): { recipe: WrittenRecipe; ingredients: NewIngredient[]; problems: Problem[] } {
	const dictionary = withMade(known, form);
	const problems: Problem[] = [];
	const missing = (at: string, what: string) =>
		void problems.push({ at, text: what, missing: true });
	const wrong = (at: string, what: string) => void problems.push({ at, text: what });
	const whole = (at: string, value: string, what: string) => {
		const typed = value.trim();
		if (typed === "") return undefined;
		if (/^\d{1,5}$/.test(typed)) return Number(typed);
		wrong(at, `${what}: whole minutes, or nothing`);
		return undefined;
	};

	const title = form.title.trim();
	if (!title) missing("title", "The recipe needs a title");
	const servings = /^\d{1,5}$/.test(form.servings.trim()) ? Number(form.servings) : 0;
	if (servings < 1 || servings > MAX_SERVINGS)
		wrong("servings", `Serves: a number from 1 to ${MAX_SERVINGS}`);
	const prep = whole("prepTime", form.prepTime, "Prep");
	const cook = whole("cookTime", form.cookTime, "Cook");
	const author = form.author.trim();
	if (!author) missing("author", "Say whose recipe it is");
	const description = form.description.trim();
	const cuisine = form.cuisine.trim();

	if (form.lines.length === 0) missing("lines", "The recipe needs an ingredient");
	const ingredients = form.lines.map((line, i): RawRecipeLine => {
		const name = nameOf(dictionary, line.key);
		if (!dictionary.entries.has(line.key))
			wrong(`line ${i}`, `${name}: no longer among the ingredients`);
		// Someone else added it since: two of them would split the grocery list.
		const made = form.made.find(({ key }) => key === line.key);
		const there = made && (known.entries.get(made.key) ?? lookup(known, made.name)?.ingredient);
		if (made && there && !sameEntry(there, made))
			wrong(`line ${i}`, `${name}: it is in the list by now. Use that one instead`);
		const amount = amountOf(line);
		if (amount === null) wrong(`line ${i}`, `${name}: the amount is a number, or nothing`);
		const unit = line.unit.trim();
		const note = line.note.trim();
		return {
			ingredient: line.key,
			...(amount ? { amount } : {}),
			...(amount && unit && unit !== "pcs" ? { unit } : {}),
			...(note ? { note } : {}),
			...(line.optional ? { optional: true } : {}),
		};
	});

	if (form.steps.length === 0) missing("steps", "The recipe needs a step");
	const steps = form.steps.map((step, i) => {
		const read = readStep(step);
		if (read.problem) wrong(`step ${i}`, `Step ${i + 1}: ${read.problem}`);
		return writtenStep(read.step);
	});

	const recipe: WrittenRecipe = {
		id,
		title,
		author,
		servings,
		...(description ? { description } : {}),
		...(cuisine ? { cuisine } : {}),
		...(form.tags.length > 0 ? { tags: form.tags } : {}),
		...(prep === undefined ? {} : { prep_time: prep }),
		...(cook === undefined ? {} : { cook_time: cook }),
		ingredients,
		steps,
	};
	const ingredientsMade = form.made.filter(({ key }) => isThere(form.lines, key));
	if (JSON.stringify([recipe, ingredientsMade]).length > MAX_RECIPE - 100)
		wrong("", "The recipe is too long");
	return { recipe, ingredients: ingredientsMade, problems };
}

/** `undefined`: to taste. `null`: not a number. */
function amountOf({ amount, exact }: FormLine): number | null | undefined {
	const typed = amount.trim();
	if (typed === "") return undefined;
	return exact !== undefined && typed === formatAmountInput(exact) ? exact : parseNumber(typed);
}

/** The step, in the order of `stepDetailsSchema`: steps are compared as JSON. */
export function readStep(form: FormStep): { step: StepDetails; problem?: string } {
	const { preparation, tools, oven, until, hold, timer } = form.kept;
	const uses = form.uses.flatMap(({ off, ...use }) => (off ? [] : [use]));
	const [minutes, most] = [form.minutes, form.most].map((typed) =>
		typed.trim() === "" ? undefined : parseNumber(typed.trim()),
	);
	const step: StepDetails = {
		...(preparation === undefined ? {} : { preparation }),
		text: form.text.trim(),
		...(uses.length === 0 ? {} : { uses }),
		...(tools === undefined ? {} : { tools }),
		...(oven === undefined ? {} : { oven }),
		...(minutes
			? {
					time: {
						minutes,
						...(most ? { max_minutes: most } : {}),
						...(form.handsOff ? { hands_off: true as const } : {}),
						...(timer === undefined ? {} : { timer }),
					},
				}
			: {}),
		...(until === undefined ? {} : { until }),
		...(hold === undefined ? {} : { hold }),
	};
	const problem = !step.text
		? "say what to do"
		: minutes === null || most === null
			? "minutes are a number, or nothing"
			: most !== undefined && minutes === undefined
				? "“at most” needs minutes too"
				: most && minutes && most <= minutes
					? "“at most” is more than the minutes"
					: "";
	return problem ? { step, problem } : { step };
}

/** What is different between two recipes as written, each in a few words. */
export function changesBetween(
	before: RawRecipe,
	after: RawRecipe,
	dictionary: Dictionary,
): string[] {
	const read = (recipe: RawRecipe) => resolveRecipe(recipe, "", dictionary, undefined, []);
	return compareRecipes(read(before), read(after));
}

/** A line's amount as its row shows it; as typed when it can't be read. */
export function formatFormLine(line: FormLine, dictionary: Dictionary): string {
	const amount = amountOf(line);
	const made = amount !== null && makeLine(dictionary, line.key, amount, line.unit, 1);
	return made ? formatLineAmount(made, 1, 1) : line.amount;
}

/** The units to choose from: those that add up on the grocery list, pieces, and the one it has. */
export function unitsFor({ key, unit }: FormLine, dictionary: Dictionary): string[] {
	const entry = dictionary.entries.get(key);
	const label = entry?.count?.label;
	const units = [
		...(entry ? convertibleUnits(entry.unit, entry.count) : []),
		"pcs",
		...(label ? [label] : []),
	].filter((one) => one !== "pcs" || !label);
	const known = unit === "" || units.includes(unit);
	return [...new Set([...units, ...(known ? [] : [unit])])];
}

/** The steps that use an ingredient, by number. */
export const stepsUsing = ({ steps }: RecipeForm, key: string): number[] =>
	steps.flatMap(({ uses }, i) =>
		uses.some(({ ingredient, off }) => ingredient === key && !off) ? [i + 1] : [],
	);

const isThere = (lines: readonly FormLine[], key: string) => lines.some((line) => line.key === key);

/** With one more ingredient, last; how much of it is still to be said. */
export function addLine(form: RecipeForm, key: string, dictionary: Dictionary): RecipeForm {
	const line = { key, amount: "", unit: defaultUnit(key, dictionary), note: "", optional: false };
	return { ...form, lines: [...form.lines, line] };
}
const defaultUnit = (key: string, dictionary: Dictionary) => {
	const entry = dictionary.entries.get(key);
	return (entry?.unit === "pcs" ? entry.count?.label : entry?.unit) ?? "pcs";
};

/** What is typed about an ingredient that isn't there yet. */
export type TypedIngredient = {
	name: string;
	unit: NewIngredient["unit"] | null;
	aisle: NewIngredient["aisle"] | null;
	/** What one piece weighs, or holds. */
	perPiece: string;
	/** Gelatin: from an animal, in an aisle that doesn't say so. */
	animal: boolean;
};

export function typedFrom(made: NewIngredient): TypedIngredient {
	const { name, unit, aisle, count, vegetarian } = made;
	const perPiece = formatAmountInput(count?.per_piece ?? null);
	return { name, unit, aisle, perPiece, animal: vegetarian === false };
}

/** Aisles that say by themselves that a recipe isn't vegetarian. */
export const saysAnimal = (aisle: string | null) => aisle === "Meat" || aisle === "Fish";

/**
 * The new ingredient, or what is still wrong with it. `dictionary`: with the form's own. `key`: the
 * one it has, when it is being changed.
 */
export function makeIngredient(
	typed: TypedIngredient,
	dictionary: Dictionary,
	key?: string,
): { made: NewIngredient } | { problem: string } {
	const name = capitalize(typed.name.trim().replace(/\s+/g, " "));
	if (!name) return { problem: "Give it a name." };
	const there = lookup(dictionary, name);
	if (there && there.key !== key)
		return { problem: `${there.ingredient.name} is already in the list.` };
	if (!typed.unit) return { problem: "Say how it is bought." };
	if (!typed.aisle) return { problem: "Choose its aisle." };
	const weight = typed.perPiece.trim();
	const perPiece = weight ? parseNumber(weight) : undefined;
	if (perPiece === null) return { problem: "What one piece weighs is a number, or nothing." };
	return {
		made: {
			key: key ?? keyFor(name, dictionary),
			name,
			unit: typed.unit,
			aisle: typed.aisle,
			...(typed.animal && !saysAnimal(typed.aisle) ? { vegetarian: false as const } : {}),
			...(perPiece ? { count: { per_piece: perPiece } } : {}),
		},
	};
}

/** What the recipe calls it until it is saved, when it gets a key of its own. */
function keyFor(name: string, { entries }: Dictionary): string {
	const slug = (plainText(name).match(/[a-z0-9]+/g) ?? ["ingredient"]).join("_");
	const short = slug.slice(0, 30).replace(/_$/, "");
	for (let n = 1; ; n++) {
		const key = n === 1 ? short : `${short}_${n}`;
		if (!entries.has(key)) return key;
	}
}

/** The form knowing that new ingredient, in place of what it was before. */
export function putMade(form: RecipeForm, one: NewIngredient, known: Dictionary): RecipeForm {
	const before = withMade(known, form);
	const made = [...form.made.filter(({ key }) => key !== one.key), one];
	const now = withMade(known, { made });
	// Without an amount its unit is only the usual one.
	const lines = form.lines.map((line) =>
		line.key === one.key && !line.amount.trim() && line.unit === defaultUnit(line.key, before)
			? { ...line, unit: defaultUnit(line.key, now) }
			: line,
	);
	return { ...form, lines, made };
}

/** Without that ingredient. The steps let go of it too, unless it is there a second time. */
export function removeLine(form: RecipeForm, at: number): RecipeForm {
	const key = form.lines[at]?.key;
	const lines = form.lines.filter((_, i) => i !== at);
	if (key === undefined || isThere(lines, key)) return { ...form, lines };
	const steps = form.steps.map((step) => ({
		...step,
		uses: step.uses.filter(({ ingredient }) => ingredient !== key),
	}));
	return { ...form, lines, steps };
}

/** With `key` in place of that ingredient, as much of it as makes sense, and in its steps. */
export function swapLine(
	form: RecipeForm,
	at: number,
	key: string,
	dictionary: Dictionary,
): RecipeForm {
	const line = form.lines[at];
	if (!line) return form;
	const amount = amountOf(line) ?? undefined;
	const was = makeLine(dictionary, line.key, amount, line.unit, 1);
	const made = was && carryOver(dictionary, was, key, 1, {});
	const pieces = made?.unit === "pcs" ? made.count?.label : made?.unit;
	const next: FormLine = {
		key,
		amount: formatAmountInput(made?.amount ?? null),
		...(made?.amount ? { exact: made.amount } : {}),
		unit: made?.amount ? (pieces ?? "pcs") : defaultUnit(key, dictionary),
		note: line.note,
		optional: line.optional,
	};
	const lines = form.lines.with(at, next);
	if (isThere(lines, line.key)) return { ...form, lines };
	const steps = form.steps.map((step) => ({
		...step,
		uses: step.uses
			.filter(({ ingredient }) => ingredient !== key)
			.map((use) => (use.ingredient === line.key ? { ...use, ingredient: key } : use)),
	}));
	return { ...form, lines, steps };
}

/** The step with that ingredient, or without it. */
export function flipUse(step: FormStep, key: string): FormStep {
	const uses = step.uses.some(({ ingredient }) => ingredient === key)
		? step.uses.map((use) => {
				if (use.ingredient !== key) return use;
				const { off, ...rest } = use;
				return off ? rest : { ...rest, off: true as const };
			})
		: [...step.uses, { ingredient: key }];
	return { ...step, uses };
}

/** The list with one of it a place up (-1) or down (1). */
export function move<T>(list: readonly T[], at: number, by: -1 | 1): T[] {
	const [one, other] = [list[at], list[at + by]];
	return one === undefined || other === undefined
		? [...list]
		: list.with(at, other).with(at + by, one);
}

/** A tag as it is written; empty for one that can't be added. */
export function readTag(typed: string, tags: readonly string[]): string {
	const tag = typed.trim().replace(/\s+/g, " ").toLowerCase();
	return tag === VEGETARIAN_TAG || tags.includes(tag) ? "" : tag;
}
