/**
 * Changing a recipe for good (docs/ROADMAP.md, step E): what an AI app asks for becomes a new
 * version, with a line on what changed, or a reason why not. Nothing is ever overwritten: going
 * back makes a new version too. Decided against the versions there are, so the server must
 * decide and save in one step (worker/household.ts).
 */
import { z } from "zod";
import { type Answer, findRecipe, noSuchRecipe } from "./assistant";
import { type Data, lookup, type Recipe, type RecipeLine, resolveRecipe } from "./data";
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
import { isItem, type Plan, plannedDates, recipeDates } from "./plan";
import { MAX_SERVINGS } from "./planCodec";
import { type RawRecipe, type RawRecipeLine, recipeLineSchema, recipeSchema } from "./schema";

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
					"The ingredient's key, from get_recipe or find_ingredients",
				),
			}),
		)
		.min(1),
});
export type WrittenRecipe = z.infer<typeof writtenSchema>;

/** Far more than any recipe: the longest shared one is 1,700 characters. */
const MAX_RECIPE = 20_000;

/** A stored version of a recipe. Version 0 is the shared one and isn't stored. */
export type Version = {
	version: number;
	date: IsoDate;
	/** The name of who made it, or their id when they have left. */
	by: string;
	/** What changed. */
	what: string;
	hidden: boolean;
	/** As in a recipe file; `null`: the shared one. */
	recipe: unknown;
};

export type RecipeWish =
	/** `version` is the one the change was made from. */
	| { do: "change"; version: number; recipe: WrittenRecipe }
	/** 0: the shared recipe. */
	| { do: "restore"; recipe: string; version: number };

/** What to store. */
export type NewVersion = Pick<Version, "version" | "what" | "hidden"> & {
	id: string;
	recipe: RawRecipe | null;
};
/** The version to save, if any, the edits that go with it, and what to say once it is done. */
export type PlannedVersion = Answer & { save?: NewVersion; edits: Edit[] };

const refused = (text: string): PlannedVersion => ({ text, edits: [], failed: true });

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
};

export function planVersion(wish: RecipeWish, now: RecipesNow): PlannedVersion {
	return wish.do === "change" ? change(wish, now) : restore(wish, now);
}

function change(
	{ version: from, recipe: wanted }: Extract<RecipeWish, { do: "change" }>,
	now: RecipesNow,
): PlannedVersion {
	const { data, versionsOf } = now;
	const before = data.recipeById.get(wanted.id);
	if (!before) return refused(`Nothing was changed. ${noSuchRecipe(wanted.id, data)}`);
	const { recipe: after, problems } = check(wanted, data);
	if (!after) return refused(["Nothing was changed.", ...problems].join("\n"));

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
				asWritten(before, at),
			].join("\n"),
		);
	}
	const what = compareRecipes(before, after).join("; ");
	const save = { id: after.id, version: at + 1, what, hidden: current?.hidden ?? false };
	return saved(before, after, { ...save, recipe: toWritten(after) }, now);
}

function restore(
	{ recipe: name, version: to }: Extract<RecipeWish, { do: "restore" }>,
	now: RecipesNow,
): PlannedVersion {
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
	const what = [
		to === 0 ? "Back to the original" : `Back to version ${to}`,
		...(changes.length > 0 ? [changes.join("; ")] : []),
	].join(": ");
	return saved(
		before,
		after,
		{ id, version: at + 1, what, hidden, recipe: original ? null : toWritten(after) },
		now,
	);
}

function saved(
	before: Recipe,
	after: Recipe,
	save: NewVersion,
	{ plan, today }: RecipesNow,
): PlannedVersion {
	const edits = rescaled(plan, after.id, before.servings, after.servings);
	const dates = (recipeDates(plan).get(after.id) ?? []).filter((date) => date >= today);
	const lines = [
		`Saved ${nameVersion(after, save.version)}: ${save.what}`,
		dates.length > 0
			? `It is planned ${formatPlannedOn(dates, today)}: that and the grocery list follow.`
			: "",
		edits.length > 0
			? "Amounts changed by hand on a planned meal were converted to the new number of servings."
			: "",
		`To undo: restore_recipe with version ${save.version - 1}.`,
	];
	return { text: lines.filter(Boolean).join("\n"), save, edits };
}

/**
 * A meal's own amounts are kept for the recipe's servings. When those change, the amounts
 * change with them, so that each person still gets what was asked for.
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
										change: { ...change, amount: (change.amount * to) / from },
									},
								]
							: [],
					),
		);
}

/** A recipe someone wants to save, resolved; or everything that is wrong with it. */
function check(wanted: WrittenRecipe, data: Data): { recipe: Recipe | null; problems: string[] } {
	const problems = wanted.ingredients.flatMap(({ ingredient }) =>
		data.dictionary.entries.has(ingredient) ? [] : [noSuchIngredient(ingredient, data)],
	);
	if (JSON.stringify(wanted).length > MAX_RECIPE) problems.push("The recipe is too long.");
	if (problems.length > 0) return { recipe: null, problems };
	const recipe = resolveRecipe(wanted, "recipe", data.dictionary, undefined, problems);
	return { recipe: problems.length > 0 ? null : recipe, problems };
}

/** A stored version, resolved; `null` when it can't be read (any more). */
export function readVersion(stored: unknown, id: string, data: Data): Recipe | null {
	const read = recipeSchema.safeParse(stored);
	if (!read.success) return null;
	if (read.data.ingredients.some((line) => !data.dictionary.entries.has(line.ingredient)))
		return null;
	return resolveRecipe({ ...read.data, id }, id, data.dictionary, undefined, []);
}

function noSuchIngredient(key: string, data: Data): string {
	const known = lookup(data.dictionary, key);
	if (known) return `"${key}" is not an ingredient's key: use "${known.key}".`;
	const near = suggest(data.dictionary, key.replaceAll("_", " "), 3).map((found) => found.key);
	return `There is no ingredient "${key}". ${near.length > 0 ? `Close to it: ${near.join(", ")}.` : "find_ingredients looks for one."}`;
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
		...(prepTime === undefined ? {} : { prepTime }),
		...(cookTime === undefined ? {} : { cookTime }),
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
		steps: recipe.steps,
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

function compareSteps(before: readonly string[], after: readonly string[]): string[] {
	if (before.length !== after.length)
		return [`${formatCount(before.length, "step")} → ${after.length}`];
	const changed = after.flatMap((step, i) => (step === before[i] ? [] : [i + 1]));
	if (changed.length === 0) return [];
	return [`${changed.length === 1 ? "step" : "steps"} ${changed.join(", ")} changed`];
}

const nameVersion = ({ title, servings }: Recipe, version: number) =>
	`${title}, ${formatServes(servings)}, ${version === 0 ? "the original" : `version ${version}`}`;

/** A recipe to be changed and sent back. */
export const asWritten = (recipe: Recipe, version: number) =>
	`Version ${version}, as change_recipe takes it:\n${JSON.stringify(toWritten(recipe))}`;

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

/** Ingredients by name, with what a recipe needs to know to use them. */
export function findIngredients(names: readonly string[], { dictionary }: Data): Answer {
	const entryLine = (key: string) => {
		const entry = dictionary.entries.get(key);
		if (!entry) return key;
		const { label, perPiece } = entry.count ?? {};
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
	};
	const lines = names.flatMap((name) => {
		const found = lookup(dictionary, name);
		if (found) return [`"${name}": ${entryLine(found.key)}`];
		const near = suggest(dictionary, name, 4);
		if (near.length === 0) return [`"${name}": there is none, and nothing like it.`];
		return [
			`"${name}": there is none by that name. The nearest:`,
			...near.map(({ key }) => `- ${entryLine(key)}`),
		];
	});
	return { text: lines.join("\n") };
}
