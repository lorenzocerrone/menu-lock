/**
 * What an AI app wants changed in one planned meal (docs/ROADMAP.md, step M), as the
 * edits the app itself makes when someone taps an ingredient. Each says what the meal
 * becomes, so asking again changes nothing. Ingredients go by name: the meal's own as
 * it is now, or the recipe's when it was left out or swapped.
 */
import { applyChanges, changeFor, freeKey, type PlannedLine, withServings } from "./changes";
import { type Data, type Dictionary, foodsOf, lookup, type Recipe, type RecipeLine } from "./data";
import { applyEdit, type Edit } from "./edits";
import { parseNumber, readQuantity } from "./extras";
import { formatPlannedAmount } from "./format";
import { capitalize } from "./grocery";
import { findMeal, isItem, type MealChange, type Plan, type RecipeMeal } from "./plan";
import { parseUnit } from "./units";

/** Quantities are for the servings planned, such as "300 g", "2" or "to taste". */
export type WantedChange =
	| { do: "leave_out"; ingredient: string }
	| { do: "set"; ingredient: string; quantity: string }
	/** `quantity` absent: as much as the recipe has of what it replaces. */
	| { do: "swap"; ingredient: string; instead: string; quantity?: string | undefined }
	/** `quantity` absent: to taste. */
	| { do: "add"; ingredient: string; quantity?: string | undefined }
	/** Back to the recipe's own; something added goes. */
	| { do: "put_back"; ingredient: string };

/** The edits for all of `wanted`, one after the other, and what is wrong with it. */
export function editsForMeal(
	wanted: readonly WantedChange[],
	plan: Plan,
	meal: RecipeMeal,
	recipe: Recipe,
	data: Data,
): { edits: Edit[]; problems: string[] } {
	const edits: Edit[] = [];
	const problems: string[] = [];
	let now = meal;
	for (const change of wanted) {
		const more = editsFor(change, now, recipe, data.dictionary);
		if (typeof more === "string") {
			problems.push(more);
			continue;
		}
		const next = mealAfter(plan, now, more);
		// An amount can be what it was already, however it is written.
		if (
			change.do !== "put_back" &&
			looks(next, recipe, data.dictionary) === looks(now, recipe, data.dictionary)
		)
			continue;
		edits.push(...more);
		now = next;
	}
	return { edits, problems };
}

/** The meal after some edits to it. */
function mealAfter(plan: Plan, meal: RecipeMeal, edits: readonly Edit[]): RecipeMeal {
	const found = findMeal(plan, meal.id);
	if (!found) return meal;
	const alone = { plan: { dates: { [found.date]: [meal] }, extras: [] }, ticks: {}, purchases: [] };
	const after = findMeal(edits.reduce(applyEdit, alone).plan, meal.id)?.meal;
	return after && !isItem(after) ? after : meal;
}

/** "Egg 2", as the meal has it. */
export const describePlanned = (line: PlannedLine, meal: RecipeMeal, recipe: Recipe) =>
	`${line.name} ${formatPlannedAmount(line, meal.servings ?? recipe.servings, recipe.servings)}`.trim();

/** What a meal is made of, to tell whether something changed: 0.1 kg and 100 g are the same. */
function looks(meal: RecipeMeal, recipe: Recipe, dictionary: Dictionary): string {
	const { lines, skipped } = applyChanges(recipe, meal.changes, dictionary);
	return JSON.stringify([
		lines.map(({ key, instead, free, perServing, aside }) => [
			key,
			instead?.key,
			free?.quantity,
			perServing?.toFixed(6),
			aside && [aside.unit, aside.perServing.toFixed(6)],
		]),
		skipped.map((line) => line.key),
	]);
}

/** The edits for one change, none when it is so already, or why it can't be made. */
function editsFor(
	wanted: WantedChange,
	meal: RecipeMeal,
	recipe: Recipe,
	dictionary: Dictionary,
): Edit[] | string {
	const { id, changes } = meal;
	const { lines } = applyChanges(recipe, changes, dictionary);
	const foods = foodsOf(dictionary);
	const change = (change: MealChange): Edit => ({
		do: "changeMeal",
		id,
		change: withServings(change, recipe.servings),
	});
	const reset = (key: string): Edit => ({ do: "resetChange", id, key });

	const isNamed = (name: string) => {
		const key = lookup(foods, name)?.key;
		return (line: RecipeLine) => line.key === key || line.key === freeKey(name);
	};
	const is = isNamed(wanted.ingredient);
	const own = recipe.lines.find(is);
	const inMeal = lines.find(is);
	/** The line the change is about: under its own name, or what stands in for it. */
	const line = inMeal ?? lines.find((one) => own && one.instead?.key === own.key);
	/** What the edit is stored under: the recipe's ingredient, or the added one. */
	const key = inMeal ? (inMeal.instead?.key ?? inMeal.key) : own?.key;
	if (wanted.do !== "add" && key === undefined)
		return `"${wanted.ingredient}" is not in this meal.`;

	/** The quantity as stored: for the recipe's own servings. */
	const quantityFor = (text: string, of: string): { amount?: number; unit?: string } | string => {
		if (isToTaste(text)) return {};
		const [number = "", unit, ...more] = (readQuantity(text) ?? "").split(" ");
		const amount = parseNumber(number);
		if (amount === null || more.length > 0)
			return `"${text}" is not an amount: write a number and a unit, such as "300 g", "0.5 l" or "2", or "to taste".`;
		const entry = dictionary.entries.get(of);
		const counted = entry?.unit === "pcs" || entry?.count?.per_piece !== undefined;
		const written = unit ?? (counted ? undefined : entry?.unit);
		return {
			amount: (amount * recipe.servings) / (meal.servings ?? recipe.servings),
			// No unit is a count of pieces.
			...(written === undefined || parseUnit(written) === "pcs" ? {} : { unit: written }),
		};
	};
	/** `there`, with another quantity. */
	const setLine = (there: PlannedLine, text: string): Edit[] | string => {
		const { instead } = there;
		if (there.free) {
			const free = { name: there.name, quantity: readQuantity(text) };
			return [
				change(
					instead
						? { kind: "swapFree", key: instead.key, ...free }
						: { kind: "addFree", key: there.key, ...free },
				),
			];
		}
		const quantity = quantityFor(text, there.key);
		if (typeof quantity === "string") return quantity;
		if (!instead)
			return [
				change({ kind: there.change === "add" ? "add" : "set", key: there.key, ...quantity }),
			];
		// A swap without an amount takes the recipe's.
		if (quantity.amount === undefined) return noTaste(there.name);
		return [change({ kind: "swap", key: instead.key, for: there.key, ...quantity })];
	};
	const addNew = (name: string, text: string | undefined): Edit[] | string => {
		const known = lookup(foods, name);
		if (!known) {
			const free = { key: freeKey(name), name: tidy(name), quantity: readQuantity(text) };
			return [change({ kind: "addFree", ...free })];
		}
		const quantity = quantityFor(text ?? TO_TASTE, known.key);
		return typeof quantity === "string"
			? quantity
			: [change({ kind: "add", key: known.key, ...quantity })];
	};
	const already = (there: RecipeLine) =>
		`${there.name} is in this meal already: set how much there should be of it altogether.`;

	switch (wanted.do) {
		case "leave_out":
			if (key === undefined) return [];
			return [inMeal?.change === "add" ? reset(key) : change({ kind: "skip", key })];

		case "put_back":
			return key !== undefined && changeFor(changes, key) ? [reset(key)] : [];

		case "set": {
			// One that was left out or swapped comes back with it.
			const there = inMeal ?? own;
			return there ? setLine(there, wanted.quantity) : [];
		}

		case "add": {
			if (inMeal?.change === "add")
				return wanted.quantity === undefined ? [] : setLine(inMeal, wanted.quantity);
			if (inMeal) return already(inMeal);
			if (own) return `The recipe has ${own.name}, and this meal doesn't: use put_back.`;
			return addNew(wanted.ingredient, wanted.quantity);
		}

		case "swap": {
			if (key === undefined) return [];
			const { instead: name, quantity: text } = wanted;
			const isNew = isNamed(name);
			if (line && isNew(line)) return text === undefined ? [] : setLine(line, text);
			const original = recipe.lines.find((one) => one.key === key);
			if (original && isNew(original))
				return text === undefined ? [reset(key)] : setLine(original, text);
			const there = [...lines, ...recipe.lines].find(isNew);
			if (there)
				return `${there.name} is in this meal or its recipe already: leave out ${line?.name ?? wanted.ingredient}, and set how much there should be of ${there.name} altogether.`;
			if (line?.change === "add") {
				if (text === undefined) return `Say how much ${tidy(name)} there should be.`;
				const added = addNew(name, text);
				return typeof added === "string" ? added : [reset(key), ...added];
			}
			const known = lookup(foods, name);
			if (!known)
				return [change({ kind: "swapFree", key, name: tidy(name), quantity: readQuantity(text) })];
			if (text === undefined) return [change({ kind: "swap", key, for: known.key })];
			const quantity = quantityFor(text, known.key);
			if (typeof quantity === "string") return quantity;
			if (quantity.amount === undefined) return noTaste(known.ingredient.name);
			return [change({ kind: "swap", key, for: known.key, ...quantity })];
		}
	}
}

const TO_TASTE = "to taste";
const isToTaste = (text: string) => text.trim().toLowerCase() === TO_TASTE;
const noTaste = (name: string) => `${name} replaces another ingredient, so it needs an amount.`;
const tidy = (name: string) => capitalize(name.trim());
