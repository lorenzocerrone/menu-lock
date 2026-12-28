import type { Data } from "../lib/data";
import { formatExtra, formatUnknownRecipe } from "../lib/format";
import { isItem, type MealEntry } from "../lib/plan";

/** What a planned meal is called: its recipe's title, or the extra's name. */
export const mealTitle = (entry: MealEntry, data: Data) =>
	isItem(entry)
		? formatExtra(entry.item, data.dictionary).name
		: (data.recipeById.get(entry.recipe)?.title ?? formatUnknownRecipe(entry.recipe));
