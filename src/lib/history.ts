/**
 * What the household has cooked (docs/ROADMAP.md, step A). Every planned recipe
 * counts once its day has passed; extras on a day don't. The last two weeks are
 * still in the shared plan, where a late change can reach them; older meals are
 * records of their own on the server.
 */
import { z } from "zod";
import type { Data } from "./data";
import { type IsoDate, isIsoDate } from "./dates";
import { day, type EntryId, isItem, type MealChange, type Plan, plannedDates } from "./plan";

/** A recipe cooked, once. */
export type CookedMeal = {
	/** The planned meal's id, so it can't be recorded twice. */
	id: EntryId;
	date: IsoDate;
	recipe: string;
	/** The recipe's title at the time, or its id if it was unknown: readable even once the recipe is gone. */
	title: string;
	/** For how many; `null` when the recipe was unknown and the meal didn't say. */
	servings: number | null;
	changes?: MealChange[];
};

/** Whether a stored record can be used. Its changes are only passed on. */
export const cookedSchema = z.object({
	id: z.string(),
	date: z.string().refine(isIsoDate),
	recipe: z.string(),
	title: z.string(),
	servings: z.number().nullable(),
});

/** The recipes planned for the days before `before`, in order. */
export function cookedBefore(plan: Plan, before: IsoDate, data: Data): CookedMeal[] {
	return plannedDates(plan)
		.filter((date) => date < before)
		.flatMap((date) =>
			day(plan, date).flatMap((meal) => {
				if (isItem(meal)) return [];
				const { id, recipe, changes } = meal;
				const known = data.recipeById.get(recipe);
				const servings = meal.servings ?? known?.servings ?? null;
				const cooked = { id, date, recipe, title: known?.title ?? recipe, servings };
				return [changes?.length ? { ...cooked, changes } : cooked];
			}),
		);
}

/** The day each recipe was last cooked, by recipe. */
export type CookedOn = Readonly<Record<string, IsoDate>>;

/** The day each recipe was last cooked: in these meals, or as `known` already. */
export function lastCooked(
	meals: readonly Pick<CookedMeal, "recipe" | "date">[],
	known: CookedOn = {},
): Map<string, IsoDate> {
	const last = new Map(Object.entries(known));
	for (const { recipe, date } of meals) if (date > (last.get(recipe) ?? "")) last.set(recipe, date);
	return last;
}
