/**
 * A planned meal can change its recipe for that one meal: swap an ingredient,
 * leave one out, use more or less, add one. The recipe itself never changes.
 * The changes live on the meal in the plan, so the grocery list follows them
 * and everyone in the household sees them.
 */
import {
	type Data,
	type Dictionary,
	makeLine,
	normalizeName,
	type Recipe,
	type RecipeLine,
} from "./data";
import { isItem, type MealChange, type Plan } from "./plan";

/** A line of a planned meal, with what was changed about it, if anything. */
export type PlannedLine = RecipeLine & {
	/** "swap": it replaces `instead`; "set": its amount differs; "add": the recipe doesn't have it. */
	change?: "swap" | "set" | "add";
	/** For a swap: the key and name of the recipe's ingredient it replaces. */
	instead?: { key: string; name: string };
	/**
	 * Set when the ingredient was typed freely and is not in the dictionary: its
	 * quantity as written. Such a line has no amount: nothing scales or sums it.
	 */
	free?: { quantity: string | null };
};

/** The key of a freely typed ingredient: stable per name, and never a dictionary key. */
export function freeKey(name: string): string {
	return `custom:${normalizeName(name)}`;
}

/** A line for an ingredient that is not in the dictionary. */
function freeLine(name: string, quantity: string | null): PlannedLine {
	return {
		key: freeKey(name),
		name,
		amount: null,
		unit: null,
		optional: false,
		perServing: null,
		free: { quantity: quantity?.trim() || null },
	};
}

/** The unit of a resolved line as a recipe would write it: pieces are written without a unit. */
function unitText(line: RecipeLine): string | undefined {
	return line.unit === null || line.unit === "pcs" ? undefined : line.unit;
}

/**
 * A recipe line's quantity, for the ingredient swapped in for it. Tried in
 * order, the first that converts wins: the amount as the recipe wrote it
 * ("1 onion" becomes 1 red onion), the same weight or volume (8 chicken thighs,
 * 960 g, become 960 g of chicken breast), the same number of pieces (a can of
 * 400 g becomes 400 g of flour, 2 scallions become 2 onions). If none converts
 * (2 tbsp of oil, for salt sold by weight), the recipe's own amount is kept as
 * written, and the grocery list shows it beside the total ("2 tbsp").
 */
export function carryOver(
	dictionary: Dictionary,
	line: RecipeLine,
	to: string,
	servings: number,
	keep: { note?: string | undefined; optional?: boolean },
): RecipeLine | null {
	const attempts: [number | undefined, string | undefined][] = [
		[line.amount ?? undefined, unitText(line)],
	];
	const from = dictionary.entries.get(line.key);
	if (from && line.perServing !== null) {
		const total = line.perServing * servings; // in the shopping unit of `from`
		const perPiece = from.count?.per_piece;
		if (from.unit === "pcs") {
			// A piece of a pcs ingredient weighs `per_piece` grams.
			if (perPiece) attempts.push([total * perPiece, "g"]);
			attempts.push([total, undefined]);
		} else {
			attempts.push([total, from.unit]);
			if (perPiece) attempts.push([total / perPiece, undefined]);
		}
	}
	for (const [amount, unit] of attempts) {
		const made = makeLine(dictionary, to, amount, unit, servings, keep);
		if (made === null || made.perServing !== null) return made;
	}
	const [amount, unit] = attempts[0] ?? [undefined, undefined];
	return makeLine(dictionary, to, amount, unit, servings, keep);
}

/** The amount a change asks for, for the recipe's servings as they are now. */
function amountFor(
	{ amount, servings }: { amount?: number; servings?: number },
	recipe: Recipe,
): number | undefined {
	if (amount === undefined || servings === undefined || servings === recipe.servings) return amount;
	return (amount * recipe.servings) / servings;
}

/** The change, saying how many its amount is for: `servings`, unless it says so already. */
export function withServings(change: MealChange, servings: number): MealChange {
	return "amount" in change && change.amount !== undefined && change.servings === undefined
		? { ...change, servings }
		: change;
}

/**
 * The plan with every amount set by hand saying how many it is for. Those that don't
 * yet are from an older app, and are for the recipe as it is now. The same plan when
 * all do.
 */
export function withAllServings(plan: Plan, data: Data): Plan {
	let changed = false;
	const dates = Object.fromEntries(
		Object.entries(plan.dates).map(([date, meals]) => [
			date,
			meals.map((meal) => {
				const recipe = isItem(meal) ? undefined : data.recipeById.get(meal.recipe);
				if (isItem(meal) || !meal.changes || !recipe) return meal;
				const changes = meal.changes.map((change) => withServings(change, recipe.servings));
				if (changes.every((change, i) => change === meal.changes?.[i])) return meal;
				changed = true;
				return { ...meal, changes };
			}),
		]),
	);
	return changed ? { ...plan, dates } : plan;
}

/**
 * The meal's ingredient lines after its changes, and the recipe lines it
 * leaves out. A change that names an ingredient the recipe or the dictionary
 * doesn't have is ignored.
 */
export function applyChanges(
	recipe: Recipe,
	changes: readonly MealChange[] | undefined,
	dictionary: Dictionary,
): { lines: PlannedLine[]; skipped: RecipeLine[] } {
	if (!changes || changes.length === 0) return { lines: recipe.lines, skipped: [] };
	const byKey = new Map(
		changes.filter((c) => c.kind !== "add" && c.kind !== "addFree").map((c) => [c.key, c]),
	);
	const lines: PlannedLine[] = [];
	const skipped: RecipeLine[] = [];

	for (const line of recipe.lines) {
		const change = byKey.get(line.key);
		const keep = { note: line.note, optional: line.optional };
		if (!change) {
			lines.push(line);
		} else if (change.kind === "skip") {
			skipped.push(line);
		} else if (change.kind === "set") {
			const made = makeLine(
				dictionary,
				line.key,
				amountFor(change, recipe),
				change.unit,
				recipe.servings,
				keep,
			);
			lines.push(made ? { ...made, change: "set" } : line);
		} else if (change.kind === "swap") {
			// No amount given, nor "to taste": the recipe's own quantity, carried over to the new ingredient.
			const made =
				change.amount === undefined && !change.toTaste
					? carryOver(dictionary, line, change.for, recipe.servings, keep)
					: makeLine(
							dictionary,
							change.for,
							amountFor(change, recipe),
							change.unit,
							recipe.servings,
							keep,
						);
			lines.push(
				made ? { ...made, change: "swap", instead: { key: line.key, name: line.name } } : line,
			);
		} else if (change.kind === "swapFree") {
			lines.push({
				...freeLine(change.name, change.quantity),
				change: "swap",
				instead: { key: line.key, name: line.name },
			});
		}
	}
	for (const change of changes) {
		if (change.kind === "addFree") {
			lines.push({ ...freeLine(change.name, change.quantity), change: "add" });
		} else if (change.kind === "add") {
			const made = makeLine(
				dictionary,
				change.key,
				amountFor(change, recipe),
				change.unit,
				recipe.servings,
			);
			if (made) lines.push({ ...made, change: "add" });
		}
	}
	return { lines, skipped };
}

/** The change a meal has for an ingredient key, if any. */
export function changeFor(
	changes: readonly MealChange[] | undefined,
	key: string,
): MealChange | undefined {
	return changes?.find((c) => c.key === key);
}

/** The changes with `change` put in: it replaces any earlier change for the same key. */
export function withChange(
	changes: readonly MealChange[] | undefined,
	change: MealChange,
): MealChange[] {
	return [...withoutChange(changes, change.key), change];
}

/** The changes without the one for `key`: that ingredient is back to the recipe's. */
export function withoutChange(
	changes: readonly MealChange[] | undefined,
	key: string,
): MealChange[] {
	return (changes ?? []).filter((c) => c.key !== key);
}
