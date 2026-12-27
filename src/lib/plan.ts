/**
 * The meal plan and its operations (REWRITE_PLAN §5.4). A plan is plain data
 * and every operation returns a new plan (or the same one when nothing
 * changes), so the store can compare by identity.
 */
import type { IsoDate } from "./dates";

/**
 * A change to one ingredient of a recipe, for one planned meal only. `key` is
 * the dictionary key of the recipe's ingredient (or of the added one). Amounts
 * are for the recipe's own servings and scale with the meal like the rest; no
 * amount is "to taste". There is at most one change per key.
 */
export type MealChange =
	/** Leave the ingredient out. */
	| { kind: "skip"; key: string }
	/** Use another ingredient instead. No amount: the recipe's, if it converts. */
	| { kind: "swap"; key: string; for: string; amount?: number; unit?: string }
	/** More or less of it. */
	| { kind: "set"; key: string; amount?: number; unit?: string }
	/** An ingredient the recipe doesn't have. */
	| { kind: "add"; key: string; amount?: number; unit?: string }
	/**
	 * Use something that is not in the dictionary instead, as typed. Its quantity
	 * is free text: shown as written, never scaled or added up.
	 */
	| { kind: "swapFree"; key: string; name: string; quantity: string | null }
	/** Add something that is not in the dictionary, as typed. `key` is `custom:<name>`. */
	| { kind: "addFree"; key: string; name: string; quantity: string | null };

/**
 * What a meal or an extra is known by, for as long as it is on the plan: it
 * stays the same when the meal moves or changes, and no two in a plan share
 * one. Made by whoever adds it (src/state/newId.ts), so it is a parameter here.
 */
export type EntryId = string;

/** A planned recipe. `servings` absent means the recipe's own; `changes` absent means none. */
export type RecipeMeal = {
	id: EntryId;
	recipe: string;
	servings?: number;
	changes?: MealChange[];
};

/**
 * An extra on a day: the same thing as a grocery extra (a dictionary
 * ingredient, or anything typed: "Leftover pizza"), but it sits on a day of the
 * plan. `buy`: it is on the grocery list, as extras are; without it, it is on
 * the plan only.
 */
export type ItemMeal = { id: EntryId; item: Extra; buy?: true };

/** One thing planned on a day. */
export type MealEntry = RecipeMeal | ItemMeal;

export function isItem(meal: MealEntry): meal is ItemMeal {
	return "item" in meal;
}

/** A grocery item added by hand, outside any recipe. */
export type Extra =
	/** A dictionary ingredient; summed like recipe lines. No unit is a count of pieces. */
	| { kind: "catalog"; key: string; amount?: number; unit?: string }
	/** Anything else. The quantity is free text, shown as typed. */
	| { kind: "custom"; name: string; quantity: string | null };

/** An extra on the plan but on no day. */
export type ExtraEntry = { id: EntryId; item: Extra };

/** Days without meals are never stored. */
export type Plan = { dates: Record<IsoDate, MealEntry[]>; extras: ExtraEntry[] };

export const EMPTY_PLAN: Plan = { dates: {}, extras: [] };

export function isEmpty(plan: Plan): boolean {
	return Object.keys(plan.dates).length === 0 && plan.extras.length === 0;
}

/** The planned days, in date order. */
export function plannedDates(plan: Plan): IsoDate[] {
	return Object.keys(plan.dates).sort();
}

/** The meals planned for `date` (empty when none). */
export function day(plan: Plan, date: IsoDate): readonly MealEntry[] {
	return plan.dates[date] ?? [];
}

/** Where a meal is on the plan, or `null` when it isn't (any more). */
export function findMeal(
	plan: Plan,
	id: EntryId,
): { date: IsoDate; index: number; meal: MealEntry } | null {
	for (const [date, meals] of Object.entries(plan.dates)) {
		const index = meals.findIndex((meal) => meal.id === id);
		const meal = meals[index];
		if (meal) return { date, index, meal };
	}
	return null;
}

/** Every meal, in date order and each day's order. */
export function entries(plan: Plan): MealEntry[] {
	return plannedDates(plan).flatMap((date) => day(plan, date));
}

/** The meals dated `from` through `to`, in order. */
export function entriesIn(plan: Plan, from: IsoDate, to: IsoDate): MealEntry[] {
	return plannedDates(plan)
		.filter((date) => from <= date && date <= to)
		.flatMap((date) => day(plan, date));
}

export function mealCount(plan: Plan): number {
	return Object.values(plan.dates).reduce((n, meals) => n + meals.length, 0);
}

/** The last date holding a meal. */
export function lastDate(plan: Plan): IsoDate | null {
	return plannedDates(plan).at(-1) ?? null;
}

/** The plan with `date`'s meals replaced; an empty list drops the day. */
function withDay(plan: Plan, date: IsoDate, meals: MealEntry[]): Plan {
	const dates = { ...plan.dates };
	if (meals.length === 0) delete dates[date];
	else dates[date] = meals;
	return { ...plan, dates };
}

/**
 * Append a recipe to a day: with `servings`, or the recipe's own when they are
 * absent or equal to `recipeServings` (stored as absent, which keeps links short).
 */
export function addMeal(
	plan: Plan,
	date: IsoDate,
	id: EntryId,
	recipe: string,
	servings?: number,
	recipeServings?: number,
): Plan {
	const meal: RecipeMeal = { id, recipe };
	if (servings !== undefined && servings !== recipeServings) meal.servings = servings;
	return withDay(plan, date, [...day(plan, date), meal]);
}

/**
 * Store every meal's servings that equal its recipe's own as absent, as
 * `setServings` does (a link written by hand or by another app may spell them
 * out). `servingsOf` gives a recipe's own servings, `undefined` when unknown.
 * Returns the same plan when nothing changes.
 */
export function withOwnServings(
	plan: Plan,
	servingsOf: (recipe: string) => number | undefined,
): Plan {
	let changed = false;
	const dates: Plan["dates"] = {};
	for (const [date, meals] of Object.entries(plan.dates)) {
		dates[date] = meals.map((meal) => {
			if (isItem(meal) || meal.servings === undefined) return meal;
			if (meal.servings !== servingsOf(meal.recipe)) return meal;
			changed = true;
			const { servings: _, ...rest } = meal;
			return rest;
		});
	}
	return changed ? { ...plan, dates } : plan;
}

/**
 * Whether one plan is likely a newer version of the other, or the same one: they
 * have a recipe in common or, when either has no recipes, an extra (on a day or
 * not). Two plans of recipes that only share "milk" are not related.
 */
export function isRelated(a: Plan, b: Plan): boolean {
	const recipes = (plan: Plan) =>
		entries(plan).flatMap((meal) => (isItem(meal) ? [] : [meal.recipe]));
	const extras = (plan: Plan) =>
		[...entries(plan).filter(isItem), ...plan.extras].map(({ item }) =>
			item.kind === "catalog" ? item.key : `custom:${item.name.trim().toLowerCase()}`,
		);
	const both = recipes(a).length > 0 && recipes(b).length > 0;
	const ids = both ? recipes : extras;
	const inA = new Set(ids(a));
	return ids(b).some((id) => inA.has(id));
}

/** The plan with one meal replaced, or taken out (`null`). The same plan when it isn't there. */
function withMeal(plan: Plan, id: EntryId, change: (meal: MealEntry) => MealEntry | null): Plan {
	const found = findMeal(plan, id);
	if (!found) return plan;
	const next = change(found.meal);
	if (next === found.meal) return plan;
	const meals = [...day(plan, found.date)];
	meals.splice(found.index, 1, ...(next ? [next] : []));
	return withDay(plan, found.date, meals);
}

/** Append an extra to a day. */
export function addItem(plan: Plan, date: IsoDate, id: EntryId, item: Extra, buy: boolean): Plan {
	if (item.kind === "custom" && item.name.trim() === "") return plan;
	return withDay(plan, date, [...day(plan, date), buy ? { id, item, buy: true } : { id, item }]);
}

/** Replace a day's ingredient (its amount or quantity changed), or whether it is on the grocery list. */
export function setItem(plan: Plan, id: EntryId, change: { item?: Extra; buy?: boolean }): Plan {
	return withMeal(plan, id, (meal) => {
		if (!isItem(meal)) return meal;
		const item = change.item ?? meal.item;
		const buy = change.buy ?? meal.buy ?? false;
		if (item === meal.item && buy === (meal.buy ?? false)) return meal;
		return buy ? { id, item, buy: true } : { id, item };
	});
}

/** Replace a planned recipe's ingredient changes (an empty list means none). */
export function setChanges(plan: Plan, id: EntryId, changes: MealChange[]): Plan {
	return withMeal(plan, id, (meal) => {
		if (isItem(meal)) return meal;
		const { changes: _, ...rest } = meal;
		return changes.length > 0 ? { ...rest, changes } : rest;
	});
}

/** Remove a meal. A day left without meals is dropped. */
export function removeMeal(plan: Plan, id: EntryId): Plan {
	return withMeal(plan, id, () => null);
}

/**
 * Put a meal on a day, keeping everything about it: at position `toIndex` among
 * that day's other meals, or at the end. Its own day is fine: that reorders it.
 */
export function moveMeal(plan: Plan, id: EntryId, to: IsoDate, toIndex?: number): Plan {
	const found = findMeal(plan, id);
	if (!found) return plan;
	const target = day(plan, to).filter((meal) => meal.id !== id);
	const at = Math.max(0, Math.min(toIndex ?? target.length, target.length));
	if (to === found.date && at === found.index) return plan;
	target.splice(at, 0, found.meal);
	return withDay(removeMeal(plan, id), to, target);
}

/**
 * Set a meal's servings. A count equal to the recipe's own is stored as
 * absent, which keeps links short. Pass `recipeServings` when the recipe is known.
 */
export function setServings(
	plan: Plan,
	id: EntryId,
	servings: number | undefined,
	recipeServings?: number,
): Plan {
	return withMeal(plan, id, (meal) => {
		if (isItem(meal)) return meal;
		const wanted = servings === recipeServings ? undefined : servings;
		if (wanted === meal.servings) return meal;
		const { servings: _, ...rest } = meal;
		return wanted === undefined ? rest : { ...rest, servings: wanted };
	});
}

/** Remove every meal, keeping the extras. */
export function clearMeals(plan: Plan): Plan {
	return { ...plan, dates: {} };
}

/** Forget the days before `today`. Past meals are never shown or shopped for. */
export function dropBefore(plan: Plan, today: IsoDate): Plan {
	const kept = Object.entries(plan.dates).filter(([date]) => date >= today);
	if (kept.length === Object.keys(plan.dates).length) return plan;
	return { ...plan, dates: Object.fromEntries(kept) };
}

export function addExtra(plan: Plan, id: EntryId, item: Extra): Plan {
	return { ...plan, extras: [...plan.extras, { id, item }] };
}

export function removeExtra(plan: Plan, id: EntryId): Plan {
	const extras = plan.extras.filter((extra) => extra.id !== id);
	return extras.length === plan.extras.length ? plan : { ...plan, extras };
}
