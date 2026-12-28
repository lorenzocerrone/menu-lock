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
import { buildDictionary, byTitle, type Data, resolveRecipe } from "./data";
import {
	type Ingredient,
	ingredientSchema,
	PLACEHOLDER_IMAGE,
	recipeLineSchema,
	recipeSchema,
} from "./schema";

/** What the server sends and a phone keeps, as it came: a newer app may read more of it. */
export type Own = {
	/** Says which recipes these are; another one means they changed. "" when there are none. */
	rev: string;
	/** The newest version of each recipe (`OwnRecipe`). */
	recipes: readonly unknown[];
	/** key → entry, as in data/ingredients.json. */
	ingredients: Readonly<Record<string, unknown>>;
};
export const NO_OWN: Own = { rev: "", recipes: [], ingredients: {} };

/** The newest version of a recipe. */
export type OwnRecipe = {
	id: string;
	version: number;
	/** Not in the list or the picker; planned meals keep it. */
	hidden: boolean;
	/** As in a recipe file. `null`: the shared one, as it is now. */
	recipe: unknown;
};

const ownSchema = z.object({
	rev: z.string(),
	recipes: z.array(z.unknown()),
	ingredients: z.record(z.string(), z.unknown()),
});
const entrySchema = z.object({ id: z.string().min(1), hidden: z.boolean().catch(false) });
/** Without what this app doesn't know, and with any id: whether an ingredient exists is checked below. */
const lenientRecipe = z.object({
	...recipeSchema.shape,
	id: z.string(),
	ingredients: z.array(z.object({ ...recipeLineSchema.shape, ingredient: z.string() })).min(1),
});
const lenientIngredient = z.object(ingredientSchema.shape);

/** What was sent or kept, or `null` when it isn't that at all. */
export function readOwn(value: unknown): Own | null {
	const read = ownSchema.safeParse(value);
	return read.success ? read.data : null;
}

/** The shared recipes and ingredients with the household's own over them, and what couldn't be read. */
export function withOwn(shared: Data, own: Own): { data: Data; problems: string[] } {
	if (own.recipes.length === 0 && Object.keys(own.ingredients).length === 0)
		return { data: shared, problems: [] };
	const problems: string[] = [];

	// A shared entry is never replaced: what is planned and bought counts on it.
	const added: [string, Ingredient][] = [];
	for (const [key, value] of Object.entries(own.ingredients)) {
		if (shared.dictionary.entries.has(key)) continue;
		const read = lenientIngredient.safeParse(value);
		if (read.success) added.push([key, read.data]);
		else problems.push(`ingredient ${key}: ${where(read.error)}`);
	}
	const dictionary =
		added.length === 0
			? shared.dictionary
			: buildDictionary(Object.fromEntries([...shared.dictionary.entries, ...added]));

	const recipeById = new Map(shared.recipeById);
	const hidden = new Set<string>();
	own.recipes.forEach((value, i) => {
		const entry = entrySchema.safeParse(value);
		if (!entry.success) {
			problems.push(`recipe ${i + 1}: ${where(entry.error)}`);
			return;
		}
		const { id } = entry.data;
		if (entry.data.hidden) hidden.add(id);
		const { recipe } = value as OwnRecipe;
		if (recipe === null) {
			if (!shared.recipeById.has(id)) problems.push(`recipe ${id}: there is no shared one`);
			return;
		}
		const read = lenientRecipe.safeParse(recipe);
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
	});
	const recipes = [...recipeById.values()].filter(({ id }) => !hidden.has(id)).sort(byTitle);
	return { data: { dictionary, recipes, recipeById }, problems };
}

/** The first field that is wrong: enough to find it, without what was written there. */
const where = (error: z.ZodError) => `check ${error.issues[0]?.path.join(".") || "all of it"}`;
