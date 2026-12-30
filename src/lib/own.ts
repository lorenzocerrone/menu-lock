/**
 * The household's own recipes and ingredients (docs/ROADMAP.md, step E), laid over the shared
 * ones from data/: its version of a shared recipe takes that one's place, under the same id.
 *
 * They were checked when they were saved. Here they are only read, one by one and leniently: a
 * newer app may have written something this one doesn't know, and one bad recipe must not take
 * the rest with it. So a recipe that can't be read gives way to the shared one, or is left out,
 * and is reported; what is stored stays as it is.
 */
import { z } from "zod";
import { buildDictionary, byTitle, type Data, type Recipe, resolveRecipe } from "./data";
import type { IsoDate } from "./dates";
import {
	type Ingredient,
	ingredientSchema,
	PLACEHOLDER_IMAGE,
	recipeLineSchema,
	recipeSchema,
	stepDetailsSchema,
	stepTimeSchema,
	stepUseSchema,
	TOOLS,
	type Tool,
} from "./schema";

/** What the server sends and a phone keeps, as it came: a newer app may read more of it. */
export type Own = {
	/** Says which recipes these are; another one means they changed. "" when there are none. */
	rev: string;
	/** The newest version of each recipe (`OwnRecipe`). */
	recipes: readonly unknown[];
	/** key → entry, as stored (`asStored`). */
	ingredients: Readonly<Record<string, unknown>>;
};
export const NO_OWN: Own = { rev: "", recipes: [], ingredients: {} };

/** The newest version of a recipe. */
export type OwnRecipe = {
	id: string;
	version: number;
	/** Not in the list or the picker; planned meals keep it. */
	hidden: boolean;
	/** As stored (`asStored`). `null`: the shared one, as it is now. */
	recipe: unknown;
	/** When this version was made, and the name of who did. Older servers don't say. */
	date?: IsoDate;
	by?: string;
};

/**
 * What a household has made is stored with the names that recipe files used until 2026-12-29.
 * It stays so: a phone with an older app doesn't know the new ones, and would leave an ingredient
 * and every recipe with it out. Both are read.
 */
const STORED_NAMES = [
	["prep_time", "prepTime"],
	["cook_time", "cookTime"],
	["per_piece", "perPiece"],
] as const;

function renamed(value: unknown, to: "stored" | "written"): unknown {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
	const names = new Map<string, string>(
		STORED_NAMES.map(([written, stored]) =>
			to === "stored" ? [written, stored] : [stored, written],
		),
	);
	return Object.fromEntries(
		Object.entries(value).map(([name, one]) => [
			names.get(name) ?? name,
			name === "count" ? renamed(one, to) : one,
		]),
	);
}
/** A recipe or an ingredient, as in data/, the way it is stored. */
export const asStored = (written: unknown) => renamed(written, "stored");
/** What was stored, as in data/. */
export const fromStored = (stored: unknown) => renamed(stored, "written");

/** What a recipe's page says about where it comes from. A shared one nobody changed has none. */
export type Mark = {
	/**
	 * `new`: the household's own; `version`: its version of a shared one; `original`: the shared one
	 * again; `unreadable`: the shared one, because the household's version can't be read.
	 */
	kind: "new" | "version" | "original" | "unreadable" | "hidden";
	version: number;
	/** There is a shared one it can go back to. */
	shared: boolean;
	date?: IsoDate | undefined;
	by?: string | undefined;
};

/** Not a deleted one, nor one whose version only a newer app can read: saving would replace it unseen. */
export const canEdit = (mark: Mark | undefined): boolean =>
	mark?.kind !== "hidden" && mark?.kind !== "unreadable";

/** One change of a recipe, for the list of them. */
export type Change = {
	version: number;
	date: IsoDate;
	by: string;
	what: string;
	/** It was deleted then. Older servers don't say. */
	hidden?: boolean | undefined;
};

const ownSchema = z.object({
	rev: z.string(),
	recipes: z.array(z.unknown()),
	ingredients: z.record(z.string(), z.unknown()),
});
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const entrySchema = z.object({
	id: z.string().min(1),
	hidden: z.boolean().catch(false),
	version: z.number().catch(1),
	date: isoDate.optional().catch(undefined),
	by: z.string().optional().catch(undefined),
});
const changesSchema = z.object({
	changes: z.array(
		z.object({
			version: z.number(),
			date: isoDate,
			by: z.string(),
			what: z.string(),
			hidden: z.boolean().optional().catch(undefined),
		}),
	),
});
const step = stepDetailsSchema.shape;
const time = stepTimeSchema.shape;
const isTool = (tool: unknown): tool is Tool => TOOLS.some((known) => known === tool);
/** Without its share it would say "all of it", so that one has to be right. */
const lenientUse = z.object({
	...stepUseSchema.shape,
	note: stepUseSchema.shape.note.catch(undefined),
});
/**
 * A step of which a detail can't be read is still the step, without that detail. In the order of
 * `stepDetailsSchema`: steps are compared as JSON (recipeChanges.ts).
 */
const lenientStep = z.object({
	preparation: step.preparation.catch(undefined),
	text: step.text,
	uses: z
		.array(z.unknown())
		.transform((uses) => uses.flatMap((use) => lenientUse.safeParse(use).data ?? []))
		.optional()
		.catch(undefined),
	tools: z
		.array(z.unknown())
		.transform((tools) => tools.filter(isTool))
		.optional()
		.catch(undefined),
	oven: step.oven.catch(undefined),
	time: z
		.object({
			minutes: time.minutes,
			max_minutes: time.max_minutes.catch(undefined),
			hands_off: time.hands_off.catch(undefined),
			timer: time.timer.catch(undefined),
		})
		.optional()
		.catch(undefined),
	until: step.until.catch(undefined),
	hold: step.hold.catch(undefined),
});
/** Without what this app doesn't know, and with any id: whether an ingredient exists is checked below. */
const lenientRecipe = z.object({
	...recipeSchema.shape,
	id: z.string(),
	ingredients: z.array(z.object({ ...recipeLineSchema.shape, ingredient: z.string() })).min(1),
	steps: z.array(z.union([step.text, lenientStep])).min(1),
});
const lenientIngredient = z.object(ingredientSchema.shape);

/** What was sent or kept, or `null` when it isn't that at all. */
export function readOwn(value: unknown): Own | null {
	const read = ownSchema.safeParse(value);
	return read.success ? read.data : null;
}

/** The changes of a recipe as the server sent them, oldest first, or `null` when it sent something else. */
export function readChanges(value: unknown): Change[] | null {
	const read = changesSchema.safeParse(value);
	return read.success ? read.data.changes : null;
}

type WithOwn = {
	data: Data;
	/** By recipe. */
	marks: ReadonlyMap<string, Mark>;
	/** What couldn't be read. */
	problems: string[];
};

/** The shared recipes and ingredients with the household's own over them. */
export function withOwn(shared: Data, own: Own): WithOwn {
	if (own.recipes.length === 0 && Object.keys(own.ingredients).length === 0)
		return { data: shared, marks: new Map(), problems: [] };
	const problems: string[] = [];

	// A shared entry is never replaced: what is planned and bought counts on it.
	const added: [string, Ingredient][] = [];
	for (const [key, value] of Object.entries(own.ingredients)) {
		if (shared.dictionary.entries.has(key)) continue;
		const read = lenientIngredient.safeParse(fromStored(value));
		if (read.success) added.push([key, read.data]);
		else problems.push(`ingredient ${key}: ${where(read.error)}`);
	}
	const dictionary =
		added.length === 0
			? shared.dictionary
			: buildDictionary(Object.fromEntries([...shared.dictionary.entries, ...added]));

	const recipeById = new Map(shared.recipeById);
	const hidden = new Set<string>();
	const marks = new Map<string, Mark>();
	own.recipes.forEach((value, i) => {
		const entry = entrySchema.safeParse(value);
		if (!entry.success) {
			problems.push(`recipe ${i + 1}: ${where(entry.error)}`);
			return;
		}
		const { id, version, date, by } = entry.data;
		if (entry.data.hidden) hidden.add(id);
		const mark = (kind: Mark["kind"]) =>
			marks.set(id, {
				kind: entry.data.hidden ? "hidden" : kind,
				version,
				shared: shared.recipeById.has(id),
				date,
				by,
			});
		mark("unreadable"); // until it is read
		const { recipe } = value as OwnRecipe;
		if (recipe === null) {
			if (!shared.recipeById.has(id)) problems.push(`recipe ${id}: there is no shared one`);
			mark("original");
			return;
		}
		const read = lenientRecipe.safeParse(fromStored(recipe));
		if (!read.success) {
			problems.push(`recipe ${id}: ${where(read.error)}`);
			return;
		}
		const unknown = read.data.ingredients.find((line) => !dictionary.entries.has(line.ingredient));
		if (unknown) {
			problems.push(`recipe ${id}: no ingredient "${unknown.ingredient}"`);
			return;
		}
		const resolved = resolveRecipe({ ...read.data, id }, id, dictionary, undefined, []);
		// Its picture is the shared one's: a household can't add any.
		const image = shared.recipeById.get(id)?.image ?? PLACEHOLDER_IMAGE;
		recipeById.set(id, { ...resolved, image });
		mark(shared.recipeById.has(id) ? "version" : "new");
	});
	const recipes = [...recipeById.values()].filter(({ id }) => !hidden.has(id)).sort(byTitle);
	return { data: { dictionary, recipes, recipeById }, marks, problems };
}

/** The recipes that were deleted and can be brought back, by title. */
export function deletedRecipes(
	{ recipeById }: Data,
	marks: ReadonlyMap<string, Mark>,
): { recipe: Recipe; mark: Mark }[] {
	return [...marks]
		.flatMap(([id, mark]) => {
			const recipe = mark.kind === "hidden" && recipeById.get(id);
			return recipe ? [{ recipe, mark }] : [];
		})
		.sort((a, b) => byTitle(a.recipe, b.recipe));
}

/** How many recipes only this household has, and how many shared ones it changed or deleted. */
export function countOwn(marks: ReadonlyMap<string, Mark>): { own: number; changed: number } {
	const all = [...marks.values()];
	return {
		own: all.filter(({ shared }) => !shared).length,
		changed: all.filter(({ shared, kind }) => shared && kind !== "original").length,
	};
}

/** The first field that is wrong: enough to find it, without what was written there. */
const where = (error: z.ZodError) => `check ${error.issues[0]?.path.join(".") || "all of it"}`;
