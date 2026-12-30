/**
 * Changing a recipe for good (docs/ROADMAP.md, step E): what an AI app asks for becomes a new
 * version, with a line on what changed, or a reason why not. Nothing is ever overwritten: going
 * back makes a new version too. Decided against the versions there are, so the server must
 * decide and save in one step (worker/household.ts).
 */
import { z } from "zod";
import { type Answer, findRecipe, noSuchRecipe } from "./assistant";
import {
	buildDictionary,
	type Data,
	type Dictionary,
	ingredientsNamed,
	lookup,
	plainText,
	type Recipe,
	type RecipeLine,
	resolveRecipe,
} from "./data";
import type { IsoDate } from "./dates";
import type { Edit } from "./edits";
import { suggest } from "./extras";
import {
	formatCount,
	formatFullDate,
	formatLineAmount,
	formatPlannedOn,
	formatServes,
	formatTiming,
} from "./format";
import { asStored, fromStored } from "./own";
import { isItem, type Plan, plannedDates, recipeDates } from "./plan";
import { MAX_SERVINGS } from "./planCodec";
import {
	AISLES,
	HOUSEHOLD_AISLE,
	type Ingredient,
	ingredientSchema,
	type RawRecipe,
	type RawRecipeLine,
	recipeLineSchema,
	recipeSchema,
} from "./schema";
import { type Step, writtenStep } from "./steps";

/** A recipe as an AI app sends it: as in a recipe file, but without a picture. */
export const writtenSchema = recipeSchema.omit({ image: true }).extend({
	id: recipeSchema.shape.id.describe("The recipe's id. Never changes."),
	author: recipeSchema.shape.author.describe("Whose recipe it is. Keep it as it is."),
	servings: recipeSchema.shape.servings
		.max(MAX_SERVINGS)
		.describe("For how many the amounts are written."),
	ingredients: z
		.array(
			recipeLineSchema.extend({
				ingredient: recipeLineSchema.shape.ingredient.describe(
					"The ingredient's key, from get_recipe or find_ingredients, or of one in new_ingredients",
				),
			}),
		)
		.min(1),
});
export type WrittenRecipe = z.infer<typeof writtenSchema>;

/** A recipe that isn't there yet: its id is made here. */
export const newRecipeSchema = writtenSchema.omit({ id: true }).extend({
	author: writtenSchema.shape.author.describe(
		"Whose recipe it is, by first name: the person's own if they don't say. Ask if you don't know it; never yours.",
	),
});

/** An ingredient that isn't there yet, sent with the recipe that uses it. */
export const newIngredientSchema = ingredientSchema.extend({
	key: z
		.string()
		.regex(/^[a-z0-9]+(_[a-z0-9]+)*$/, "must be snake_case")
		.max(40)
		.describe(
			'What the recipe\'s lines call it here, such as "brown_sugar". It gets an ending when it is saved.',
		),
	aisle: z
		.enum(AISLES.filter((aisle) => aisle !== HOUSEHOLD_AISLE))
		.describe("Meat and Fish make a recipe not vegetarian."),
});
export type NewIngredient = z.infer<typeof newIngredientSchema>;

/** Far more than any recipe: the longest shared one is 1,700 characters. */
export const MAX_RECIPE = 20_000;

/** A stored version of a recipe. Version 0 is the shared one and isn't stored. */
export type Version = {
	version: number;
	date: IsoDate;
	/** The name of who made it, or their id when they have left. */
	by: string;
	/** What changed. */
	what: string;
	hidden: boolean;
	/** As stored (own.ts); `null`: the shared one. */
	recipe: unknown;
};

export type RecipeWish =
	/** `version` is the one the change was made from. */
	| { do: "change"; version: number; recipe: WrittenRecipe; ingredients?: NewIngredient[] }
	| { do: "add"; recipe: z.infer<typeof newRecipeSchema>; ingredients?: NewIngredient[] }
	/** Out of the list and the picker. */
	| { do: "hide"; recipe: string }
	/** Among the recipes again, as it was. */
	| { do: "unhide"; recipe: string }
	/** 0: the shared recipe. */
	| { do: "restore"; recipe: string; version: number };

/** What the app itself may ask for (worker/handle.ts). `recipe` is an id. */
export const appWishSchema = z.discriminatedUnion("do", [
	z.strictObject({ do: z.literal("hide"), recipe: z.string() }),
	z.strictObject({ do: z.literal("unhide"), recipe: z.string() }),
	z.strictObject({
		do: z.literal("restore"),
		recipe: z.string(),
		version: z.number().int().min(0),
	}),
]);
/** What the form that edits a recipe sends: all of it, made from that version. */
const appChangeSchema = z.strictObject({
	do: z.literal("change"),
	version: z.number().int().min(0),
	recipe: writtenSchema,
	ingredients: z.array(newIngredientSchema).optional(),
});
/** And for a recipe that isn't there yet. */
const appAddSchema = z.strictObject({
	do: z.literal("add"),
	recipe: newRecipeSchema,
	ingredients: z.array(newIngredientSchema).optional(),
});
export type AppWish = z.infer<typeof appWishSchema>;
export type AppChange = z.infer<typeof appChangeSchema> | z.infer<typeof appAddSchema>;
/** One, or several that are saved together or not at all: then each about another recipe. */
export const appWishesSchema = z.union([
	z.union([appWishSchema, appChangeSchema, appAddSchema]).transform((wish) => [wish]),
	z
		.array(appWishSchema)
		.min(1)
		.max(1000)
		.refine((wishes) => new Set(wishes.map(({ recipe }) => recipe)).size === wishes.length),
]);

/** A version to save. */
type NewVersion = Pick<Version, "version" | "what" | "hidden"> & {
	id: string;
	/** As in a recipe file; `null`: the shared one. */
	recipe: unknown;
	/** New ones it uses, by key. */
	ingredients: Readonly<Record<string, Ingredient>>;
};
type Planned = Answer & { save?: NewVersion; edits: Edit[] };
/** The version to save, if any, the edits that go with it, and what to say once it is done. */
export type PlannedVersion = Omit<Planned, "save"> & {
	/** With the recipe and the ingredients as they are stored (own.ts). */
	save?: Omit<NewVersion, "ingredients"> & { ingredients: Readonly<Record<string, unknown>> };
};

const refused = (text: string): Planned => ({ text, edits: [], failed: true });

/** What there is when a change is asked for. */
export type RecipesNow = {
	/** The recipes of every household. */
	shared: Data;
	/** With this household's own over them. */
	data: Data;
	/** The stored versions of a recipe, oldest first. */
	versionsOf: (id: string) => readonly Version[];
	plan: Plan;
	today: IsoDate;
	/** Four random letters or digits, for the id of something new. */
	ending: () => string;
};

export function planVersion(wish: RecipeWish, now: RecipesNow): PlannedVersion {
	const { save, ...planned } = plan(wish, now);
	if (!save) return planned;
	const ingredients = Object.entries(save.ingredients).map(([key, one]) => [key, asStored(one)]);
	return {
		...planned,
		save: {
			...save,
			recipe: asStored(save.recipe),
			ingredients: Object.fromEntries(ingredients),
		},
	};
}

function plan(wish: RecipeWish, now: RecipesNow): Planned {
	switch (wish.do) {
		case "change":
			return change(wish, now);
		case "add":
			return add(wish, now);
		case "restore":
			return restore(wish, now);
		case "hide":
			return hide(wish.recipe, now);
		case "unhide":
			return unhide(wish.recipe, now);
	}
}

function change(
	{ version: from, recipe: wanted, ingredients }: Extract<RecipeWish, { do: "change" }>,
	now: RecipesNow,
): Planned {
	const { data, versionsOf } = now;
	const before = data.recipeById.get(wanted.id);
	if (!before) return refused(`Nothing was changed. ${noSuchRecipe(wanted.id, data)}`);
	const checked = check(wanted, ingredients, now);
	if ("problems" in checked)
		return refused(["Nothing was changed.", ...checked.problems].join("\n"));
	const { recipe: after, made } = checked;

	const versions = versionsOf(wanted.id);
	const current = versions.at(-1);
	const at = current?.version ?? 0;
	// Before the version is looked at: the same call made again must not look like a conflict.
	if (sameRecipe(before, after))
		return { text: `Already so: ${nameVersion(before, at)}`, edits: [] };
	if (from !== at) {
		const since = versions.filter(({ version }) => version > from).map(describeVersion);
		return refused(
			[
				`Nothing was changed: this was made from version ${from}, and the recipe is at version ${at}.`,
				...since,
				"Make the change again from the recipe as it is now, and ask the person first if the two changes clash:",
				asWritten(before, at, now),
			].join("\n"),
		);
	}
	const what = compareRecipes(before, after).join("; ");
	const save = { id: after.id, version: at + 1, what, hidden: current?.hidden ?? false };
	return saved(before, after, { ...save, recipe: toWritten(after), ingredients: made }, now);
}

function add(
	{ recipe: wanted, ingredients }: Extract<RecipeWish, { do: "add" }>,
	now: RecipesNow,
): Planned {
	const { data, ending } = now;
	const id = newKey(wanted.title, (one) => data.recipeById.has(one), ending);
	const checked = check({ ...wanted, id }, ingredients, now);
	if ("problems" in checked) return refused(["Nothing was saved.", ...checked.problems].join("\n"));
	const { recipe, made } = checked;

	// Also how the same call made again is known: it must not make a second one.
	const there = findRecipe(wanted.title, data);
	if (there) {
		const hidden = data.recipes.includes(there) ? "" : ", hidden: restore_recipe brings it back";
		return sameRecipe({ ...there, id }, recipe)
			? { text: `Already there: ${there.title} (id ${there.id}${hidden})`, edits: [] }
			: refused(
					`Nothing was saved: there is already a recipe called ${there.title} (id ${there.id}${hidden}). Ask the person whether to change that one with change_recipe, or give this one another title.`,
				);
	}
	return {
		text: [
			`Saved ${nameVersion(recipe, 1)}, id ${id}. Everyone in the household has it now.`,
			...madeLine(made),
			"It isn't planned yet: add_meals does that. To undo: hide_recipe.",
		].join("\n"),
		save: {
			id,
			version: 1,
			what: "New recipe",
			hidden: false,
			recipe: toWritten(recipe),
			ingredients: made,
		},
		edits: [],
	};
}

function hide(name: string, { data, versionsOf, plan, today }: RecipesNow): Planned {
	const recipe = findRecipe(name, data);
	if (!recipe) return refused(`Nothing was changed. ${noSuchRecipe(name, data)}`);
	const { id, title } = recipe;
	const current = versionsOf(id).at(-1);
	if (current?.hidden) return { text: `Already hidden: ${title}`, edits: [] };
	const at = current?.version ?? 0;
	return {
		text: [
			`Hidden: ${title} is no longer among the recipes.`,
			...plannedLine(plan, id, today, "it stays there, with its shopping"),
			`To undo: restore_recipe with version ${at}.`,
		].join("\n"),
		save: {
			id,
			version: at + 1,
			what: "Deleted",
			hidden: true,
			recipe: current?.recipe ?? null,
			ingredients: {},
		},
		edits: [],
	};
}

/** Unlike going back to the version before, this can't take anyone's change with it. */
function unhide(name: string, { data, versionsOf }: RecipesNow): Planned {
	const recipe = findRecipe(name, data);
	if (!recipe) return refused(`Nothing was changed. ${noSuchRecipe(name, data)}`);
	const { id, title } = recipe;
	const current = versionsOf(id).at(-1);
	if (!current?.hidden) return { text: `Already among the recipes: ${title}`, edits: [] };
	return {
		text: `${title} is among the recipes again.`,
		save: {
			id,
			version: current.version + 1,
			what: "Brought back",
			hidden: false,
			recipe: current.recipe,
			ingredients: {},
		},
		edits: [],
	};
}

/** "Brown sugar" → "brown_sugar-k3f9", with an ending that isn't `taken`. */
function newKey(name: string, taken: (key: string) => boolean, ending: () => string): string {
	const words = plainText(name).match(/[a-z0-9]+/g) ?? ["recipe"];
	const slug = words.join("_").slice(0, 40).replace(/_$/, "");
	for (;;) {
		const key = `${slug}-${ending()}`;
		if (!taken(key)) return key;
	}
}

const madeLine = (made: Readonly<Record<string, Ingredient>>) => {
	const names = Object.values(made).map(({ name, unit }) => `${name} (${unit})`);
	return names.length > 0 ? [`New ingredients: ${names.join(", ")}.`] : [];
};
const plannedLine = (plan: Plan, id: string, today: IsoDate, then: string) => {
	const dates = (recipeDates(plan).get(id) ?? []).filter((date) => date >= today);
	return dates.length > 0 ? [`It is planned ${formatPlannedOn(dates, today)}: ${then}.`] : [];
};

function restore(
	{ recipe: name, version: to }: Extract<RecipeWish, { do: "restore" }>,
	now: RecipesNow,
): Planned {
	const { shared, data, versionsOf } = now;
	const before = findRecipe(name, data);
	if (!before) return refused(`Nothing was changed. ${noSuchRecipe(name, data)}`);
	const { id } = before;
	const versions = versionsOf(id);
	const current = versions.at(-1);
	const target = versions.find(({ version }) => version === to);
	if (to !== 0 && !target)
		return refused(
			`Nothing was changed: there is no version ${to} of ${before.title}. recipe_history lists them.`,
		);
	const original = to === 0 || target?.recipe === null;
	const after = original ? shared.recipeById.get(id) : readVersion(target?.recipe, id, data);
	if (!after)
		return refused(
			original
				? `Nothing was changed: ${before.title} has no original in menu.lock.`
				: `Nothing was changed: version ${to} can't be read.`,
		);
	const hidden = target?.hidden ?? false;
	const at = current?.version ?? 0;
	const there =
		hidden === (current?.hidden ?? false) &&
		(original ? !current || current.recipe === null : sameRecipe(before, after));
	if (there) return { text: `Already so: ${nameVersion(before, at)}`, edits: [] };
	const changes = compareRecipes(before, after);
	if (hidden !== (current?.hidden ?? false)) changes.push(hidden ? "hidden" : "no longer hidden");
	const what = [
		to === 0 ? "Back to the original" : `Back to version ${to}`,
		...(changes.length > 0 ? [changes.join("; ")] : []),
	].join(": ");
	return saved(
		before,
		after,
		{
			id,
			version: at + 1,
			what,
			hidden,
			recipe: original ? null : toWritten(after),
			ingredients: {},
		},
		now,
	);
}

function saved(
	before: Recipe,
	after: Recipe,
	save: NewVersion,
	{ plan, today }: RecipesNow,
): Planned {
	const edits = rescaled(plan, after.id, before.servings, after.servings);
	const lines = [
		`Saved ${nameVersion(after, save.version)}: ${save.what}`,
		...madeLine(save.ingredients),
		...plannedLine(plan, after.id, today, "that and the grocery list follow"),
		edits.length > 0
			? "Amounts changed by hand on a planned meal were converted to the new number of servings."
			: "",
		`To undo: restore_recipe with version ${save.version - 1}.`,
	];
	return { text: lines.filter(Boolean).join("\n"), save, edits };
}

/**
 * A meal's own amounts are kept with how many they are for, so they stay right by themselves.
 * They are still converted when the recipe's servings change: a phone with an older app reads
 * them for the recipe's servings, and an amount that doesn't say yet was for the ones before.
 */
function rescaled(plan: Plan, recipe: string, from: number, to: number): Edit[] {
	if (from === to) return [];
	return plannedDates(plan)
		.flatMap((date) => plan.dates[date] ?? [])
		.flatMap((meal) =>
			isItem(meal) || meal.recipe !== recipe
				? []
				: (meal.changes ?? []).flatMap((change): Edit[] =>
						"amount" in change && change.amount !== undefined
							? [
									{
										do: "changeMeal",
										id: meal.id,
										change: {
											...change,
											amount: (change.amount * to) / (change.servings ?? from),
											servings: to,
										},
									},
								]
							: [],
					),
		);
}

/**
 * A recipe someone wants to save, resolved, with the ingredients `made` for it; or everything
 * that is wrong with them.
 */
function check(
	wanted: WrittenRecipe,
	wantedIngredients: readonly NewIngredient[] = [],
	{ data, ending }: RecipesNow,
): { recipe: Recipe; made: Record<string, Ingredient> } | { problems: string[] } {
	const problems: string[] = [];
	const made: Record<string, Ingredient> = {};
	/** What a new ingredient is called in the call → the key it has. */
	const keys = new Map<string, string>();
	let { dictionary } = data;
	for (const { key, ...entry } of wantedIngredients) {
		const at = `new ingredient ${key}`;
		if (keys.has(key)) problems.push(`${at}: it is there twice.`);
		else if (dictionary.entries.has(key))
			problems.push(`${at}: "${key}" is already an ingredient. Use it, without adding it.`);
		else if (!wanted.ingredients.some((line) => line.ingredient === key))
			problems.push(`${at}: the recipe doesn't use it.`);
		if (entry.count?.plural && !entry.count.label)
			problems.push(`${at}: count.plural without count.label.`);
		// Two entries with one name would split the grocery list.
		const known = [entry.name, ...(entry.aliases ?? [])]
			.map((name) => ({ name, found: lookup(dictionary, name) }))
			.find(({ found }) => found !== null);
		if (known?.found) {
			// The same one again: the call was made before, or another recipe brought it.
			if (sameEntry(known.found.ingredient, entry)) keys.set(key, known.found.key);
			else
				problems.push(
					`${at}: "${known.name}" is already there. Use its key: ${entryLine(known.found.key, dictionary)}`,
				);
			continue;
		}
		const own = newKey(key, (one) => dictionary.entries.has(one), ending);
		keys.set(key, own);
		made[own] = entry;
		dictionary = buildDictionary(Object.fromEntries([...dictionary.entries, [own, entry]]));
	}
	const known = { ...data, dictionary };
	const ingredients = wanted.ingredients.map((line) => ({
		...line,
		ingredient: keys.get(line.ingredient) ?? line.ingredient,
	}));
	const steps = wanted.steps.map((step) =>
		typeof step === "string" || !step.uses
			? step
			: {
					...step,
					uses: step.uses.map((use) => ({
						...use,
						ingredient: keys.get(use.ingredient) ?? use.ingredient,
					})),
				},
	);
	const tried = new Set(wantedIngredients.map(({ key }) => key));
	for (const { ingredient } of ingredients)
		if (!dictionary.entries.has(ingredient) && !tried.has(ingredient))
			problems.push(noSuchIngredient(ingredient, known));
	if (JSON.stringify([wanted, wantedIngredients]).length > MAX_RECIPE)
		problems.push("The recipe is too long.");
	if (problems.length > 0) return { problems };
	const recipe = resolveRecipe(
		{ ...wanted, ingredients, steps },
		"recipe",
		dictionary,
		undefined,
		problems,
	);
	return problems.length > 0 ? { problems } : { recipe, made };
}

/** The same thing to buy, whatever its other names are. */
export const sameEntry = (a: Ingredient, b: Ingredient) =>
	a.name === b.name &&
	a.unit === b.unit &&
	a.aisle === b.aisle &&
	a.vegetarian === b.vegetarian &&
	a.count?.label === b.count?.label &&
	a.count?.per_piece === b.count?.per_piece;

/** A stored version, resolved; `null` when it can't be read (any more). */
export function readVersion(stored: unknown, id: string, data: Data): Recipe | null {
	const read = recipeSchema.safeParse(fromStored(stored));
	if (!read.success) return null;
	if (read.data.ingredients.some((line) => !data.dictionary.entries.has(line.ingredient)))
		return null;
	return resolveRecipe({ ...read.data, id }, id, data.dictionary, undefined, []);
}

/**
 * Keys of the ingredients a name could mean: what typing it would find, then those that share a
 * word with it, the last word first ("white sugar" is Sugar).
 */
export function nearest(dictionary: Dictionary, name: string, max: number): string[] {
	const typed = suggest(dictionary, name, max).map(({ key }) => key);
	const nameOf = (key: string) => dictionary.entries.get(key)?.name ?? key;
	const sharing = (name.match(/[\p{L}]{3,}/gu) ?? [])
		.toReversed()
		.flatMap((word) =>
			[...ingredientsNamed(dictionary, word)].sort((a, b) => nameOf(a).length - nameOf(b).length),
		);
	return [...new Set([...typed, ...sharing])].slice(0, max);
}

function noSuchIngredient(key: string, data: Data): string {
	const known = lookup(data.dictionary, key);
	if (known) return `"${key}" is not an ingredient's key: use "${known.key}".`;
	const near = nearest(data.dictionary, key.replaceAll("_", " "), 3);
	return `There is no ingredient "${key}". ${near.length > 0 ? `Close to it: ${near.join(", ")}.` : "Look with find_ingredients, or add it with new_ingredients."}`;
}

/** A recipe as in a recipe file, without its picture. Read again, it is the same recipe. */
export function toWritten(recipe: Recipe): RawRecipe {
	const { id, title, author, servings, description, cuisine, tags, prepTime, cookTime } = recipe;
	return {
		id,
		title,
		author,
		servings,
		...(description === undefined ? {} : { description }),
		...(cuisine === undefined ? {} : { cuisine }),
		...(tags.length === 0 ? {} : { tags }),
		...(prepTime === undefined ? {} : { prep_time: prepTime }),
		...(cookTime === undefined ? {} : { cook_time: cookTime }),
		ingredients: recipe.lines.map((line): RawRecipeLine => {
			const unit = line.unit === "pcs" ? line.count?.label : (line.unit ?? undefined);
			return {
				ingredient: line.key,
				...(line.amount === null ? {} : { amount: line.amount }),
				...(unit === undefined ? {} : { unit }),
				...(line.note === undefined ? {} : { note: line.note }),
				...(line.optional ? { optional: true } : {}),
			};
		}),
		steps: recipe.steps.map(writtenStep),
	};
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sameRecipe = (a: Recipe, b: Recipe) => sameJson(toWritten(a), toWritten(b));

/** What is different, each in a few words: "Guanciale 150 g → 200 g". */
export function compareRecipes(before: Recipe, after: Recipe): string[] {
	const changes: string[] = [];
	const told = (what: string, a: string | undefined, b: string | undefined) => {
		if (a !== b) changes.push(`${what} ${a || "none"} → ${b || "none"}`);
	};
	told("title", before.title, after.title);
	told("author", before.author, after.author);
	if (before.servings !== after.servings)
		changes.push(`${formatServes(before.servings)} → ${after.servings}`);
	if (before.description !== after.description) changes.push("description changed");
	told("cuisine", before.cuisine, after.cuisine);
	told("tags", before.tags.join(", "), after.tags.join(", "));
	told("time", formatTiming(before), formatTiming(after));
	changes.push(...compareLines(before, after), ...compareSteps(before.steps, after.steps));
	return changes;
}

function compareLines(before: Recipe, after: Recipe): string[] {
	const amount = (line: RecipeLine, { servings }: Recipe) =>
		formatLineAmount(line, servings, servings);
	const about = (line: RecipeLine) =>
		[line.note, line.optional && "optional"].filter(Boolean).join(", ") || "no note";
	// An ingredient can be in a recipe twice ("for the dough", "for the sauce"): the first
	// one is compared with the first, the second with the second.
	const left = [...before.lines];
	const changes: string[] = [];
	const added: string[] = [];
	for (const line of after.lines) {
		const i = left.findIndex(({ key }) => key === line.key);
		const [was] = i < 0 ? [] : left.splice(i, 1);
		if (!was) added.push(`added ${line.name} ${amount(line, after)}`);
		else if (was.amount !== line.amount || was.unit !== line.unit)
			changes.push(`${line.name} ${amount(was, before)} → ${amount(line, after)}`);
		if (was && about(was) !== about(line))
			changes.push(`${line.name}: ${about(was)} → ${about(line)}`);
	}
	changes.push(...added, ...left.map(({ name }) => `without ${name}`));
	const order = ({ lines }: Recipe) => lines.map(({ key }) => key);
	if (changes.length === 0 && !sameJson(order(before), order(after)))
		changes.push("ingredients in another order");
	return changes;
}

function compareSteps(before: readonly Step[], after: readonly Step[]): string[] {
	if (before.length !== after.length)
		return [`${formatCount(before.length, "step")} → ${after.length}`];
	const changed = after.flatMap((step, i) => (sameJson(step, before[i]) ? [] : [i + 1]));
	if (changed.length === 0) return [];
	return [`${changed.length === 1 ? "step" : "steps"} ${changed.join(", ")} changed`];
}

const nameVersion = ({ title, servings }: Recipe, version: number) =>
	`${title}, ${formatServes(servings)}, ${version === 0 ? "the original" : `version ${version}`}`;

/** A recipe to be changed and sent back, with the household's own ingredients in it. */
export function asWritten(
	recipe: Recipe,
	version: number,
	now: Pick<RecipesNow, "shared" | "data">,
) {
	const own = recipe.lines.flatMap(({ key }) => {
		const entry = now.data.dictionary.entries.get(key);
		return entry && !now.shared.dictionary.entries.has(key) ? [[key, entry]] : [];
	});
	return [
		...(own.length > 0
			? [`This household's own ingredients in it: ${JSON.stringify(Object.fromEntries(own))}`]
			: []),
		`Version ${version}, as change_recipe takes it:`,
		JSON.stringify(toWritten(recipe)),
	].join("\n");
}

const describeVersion = ({ version, date, by, what }: Version) =>
	`- version ${version} · ${formatFullDate(date)} · ${by} · ${what}`;

/** Every version of a recipe, newest first. */
export function describeHistory(
	{ id, title }: Recipe,
	versions: readonly Version[],
	shared: Data,
): Answer {
	const original = shared.recipeById.has(id)
		? ["- version 0 · the original, as it is in menu.lock now"]
		: [];
	const lines = versions.toReversed().map(describeVersion);
	const head =
		lines.length === 0
			? `${title} was never changed by this household.`
			: `${title} (id ${id}) is at version ${versions.at(-1)?.version}:`;
	return { text: [head, ...lines, ...original].join("\n") };
}

/** "Garlic · key garlic · bought in g · 1 clove is 4 g · Produce". */
function entryLine(key: string, dictionary: Dictionary): string {
	const entry = dictionary.entries.get(key);
	if (!entry) return key;
	const { label, per_piece: perPiece } = entry.count ?? {};
	const grams = entry.unit === "pcs" ? "g" : entry.unit;
	return [
		entry.name,
		`key ${key}`,
		`bought in ${entry.unit}`,
		perPiece
			? `1 ${label ?? "piece"} is ${perPiece} ${grams}`
			: label
				? `counted by the ${label}`
				: "",
		entry.aisle,
	]
		.filter(Boolean)
		.join(" · ");
}

/** Ingredients by name, with what a recipe needs to know to use them. */
export function findIngredients(names: readonly string[], { dictionary }: Data): Answer {
	const lines = names.flatMap((name) => {
		const found = lookup(dictionary, name);
		if (found) return [`"${name}": ${entryLine(found.key, dictionary)}`];
		const near = nearest(dictionary, name, 5);
		if (near.length === 0) return [`"${name}": there is none, and nothing like it.`];
		return [
			`"${name}": there is none by that name. The nearest:`,
			...near.map((key) => `- ${entryLine(key, dictionary)}`),
		];
	});
	return { text: lines.join("\n") };
}
