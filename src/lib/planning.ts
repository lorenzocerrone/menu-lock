/**
 * The changes an AI app can make to the plan (docs/ROADMAP.md, steps P, G and M): what it
 * asks for becomes ordinary edits, or a reason why not. Asking for the same twice
 * is harmless, because an answer can get lost: a recipe goes on a day only once,
 * a thing is on the grocery list by itself only once, and both are told what to
 * become. Decided against the state the edits are for, so the server must do both
 * in one step (worker/household.ts).
 */
import {
	type Answer,
	describeLine,
	findRecipe,
	linesByKey,
	nameMeal,
	noSuchRecipe,
} from "./assistant";
import { applyChanges } from "./changes";
import type { Data } from "./data";
import { addDays, type IsoDate, isIsoDate } from "./dates";
import { applyEdit, type Edit, type Shared } from "./edits";
import { readQuantity, toExtra } from "./extras";
import { formatFullDate, formatLineQuantity, formatServes } from "./format";
import { type GroceryLine, lineKey, rangeEnd } from "./grocery";
import { describePlanned, editsForMeal, type WantedChange } from "./mealChanges";
import { mealNeeds } from "./needs";
import {
	day,
	type EntryId,
	type ExtraEntry,
	findMeal,
	isItem,
	type MealEntry,
	type Plan,
	plannedDates,
} from "./plan";
import { quantitiesOf } from "./ticks";

/** One meal to add. `day` is a date, "today" or "tomorrow". */
export type WantedMeal = { recipe: string; day: string; servings?: number | undefined };

/** Something to buy that is for no day. `quantity` is how much there should be, not how much more. */
export type WantedGrocery = { name: string; quantity?: string | undefined };

export type Wanted =
	| { do: "add"; meals: WantedMeal[] }
	| {
			do: "update";
			meal: EntryId;
			day?: string | undefined;
			servings?: number | undefined;
	  }
	| { do: "remove"; meal: EntryId }
	/** Its ingredients, for this meal only. */
	| { do: "changeMeal"; meal: EntryId; changes: readonly WantedChange[] }
	| { do: "addGroceries"; items: WantedGrocery[] }
	| { do: "removeGrocery"; name: string };

/** The edits to make, if any, and what to say once they are made. */
export type Planned = Answer & { edits: Edit[] };

/** The plan shows every day up to the last meal: a wrong year would make it endless. */
export const MAX_DAYS_AHEAD = 28;

/**
 * While nobody has shared anything, the household takes the plan of the first
 * phone that has one. A change made before that would make the phone lose it.
 */
export const NOTHING_SHARED: Answer = {
	text: "Nothing was changed: this household has no plan yet. Someone has to add a first meal or grocery item in the menu.lock app; after that, ask again.",
	failed: true,
};

const said = (text: string, edits: Edit[] = []): Planned => ({ text, edits });
const refused = (text: string): Planned => ({ text, edits: [], failed: true });

/** `newId` names each meal that is added. */
export function planChange(
	wanted: Wanted,
	shared: Shared,
	today: IsoDate,
	data: Data,
	newId: () => EntryId,
): Planned {
	switch (wanted.do) {
		case "add":
			return add(wanted.meals, shared, today, data, newId);
		case "update":
			return update(wanted, shared.plan, today, data);
		case "remove":
			return remove(wanted.meal, shared.plan, today, data);
		case "changeMeal":
			return changeMeal(wanted, shared, today, data);
		case "addGroceries":
			return addGroceries(wanted.items, shared, today, data, newId);
		case "removeGrocery":
			return removeGrocery(wanted.name, shared, today, data);
	}
}

/** All of them or, if one can't be, none: then the whole call can be made again. */
function add(
	meals: readonly WantedMeal[],
	shared: Shared,
	today: IsoDate,
	data: Data,
	newId: () => EntryId,
): Planned {
	const problems: string[] = [];
	const lines: string[] = [];
	const edits: Edit[] = [];
	let after = shared;
	for (const { recipe: name, day: text, servings } of meals) {
		const recipe = findRecipe(name, data);
		if (!recipe) problems.push(noSuchRecipe(name, data));
		else if (!data.recipes.includes(recipe))
			problems.push(
				`${recipe.title} is hidden: this household took it off its recipes. Ask the person, and bring it back with restore_recipe (recipe_history has the versions).`,
			);
		const date = readDay(text, today);
		if (!date.ok) problems.push(date.problem);
		if (!recipe || !date.ok) continue;

		const there = sameRecipe(after.plan, date.value, recipe.id);
		if (there) {
			lines.push(`Not added, it is already there: ${mealLine(there, date.value, data)}`);
			continue;
		}
		const id = newId();
		const meal = { do: "addMeal", id, date: date.value, recipe: recipe.id } as const;
		const edit =
			servings === undefined || servings === recipe.servings ? meal : { ...meal, servings };
		edits.push(edit);
		after = applyEdit(after, edit);
		const added = findMeal(after.plan, id);
		if (added) lines.push(`Added: ${mealLine(added.meal, date.value, data)}`);
	}
	if (problems.length > 0) return refused(["Nothing was added.", ...new Set(problems)].join("\n"));
	return said(lines.join("\n"), edits);
}

function update(
	{ meal: id, day: text, servings }: Extract<Wanted, { do: "update" }>,
	plan: Plan,
	today: IsoDate,
	data: Data,
): Planned {
	if (text === undefined && servings === undefined)
		return refused("Nothing was changed: give a new day, new servings, or both.");
	const found = upcoming(plan, id, today);
	if (!found) return refused(`Nothing was changed. ${notThere(id)}`);
	const { meal, date: from } = found;
	const edits: Edit[] = [];
	const news: string[] = [];

	const to = text === undefined ? { ok: true as const, value: from } : readDay(text, today);
	if (!to.ok) return refused(`Nothing was changed. ${to.problem}`);
	if (to.value !== from) {
		const there = isItem(meal) ? undefined : sameRecipe(plan, to.value, meal.recipe);
		if (there)
			return refused(
				`Nothing was changed: the recipe is already on that day: ${mealLine(there, to.value, data)}`,
			);
		edits.push({ do: "moveMeal", id, date: to.value });
		news.push(`moved from ${formatFullDate(from)}`);
	}
	if (servings !== undefined) {
		if (isItem(meal)) return refused("Nothing was changed: an extra has no servings.");
		const own = data.recipeById.get(meal.recipe)?.servings;
		if (servings !== (meal.servings ?? own)) {
			edits.push({ do: "setServings", id, servings: servings === own ? null : servings });
			news.push(`now ${formatServes(servings)}`);
		}
	}
	const shared: Shared = { plan, ticks: {}, purchases: [] };
	const after = findMeal(edits.reduce(applyEdit, shared).plan, id)?.meal ?? meal;
	const what = mealLine(after, to.value, data);
	return said(edits.length === 0 ? `Already so: ${what}` : `${what} (${news.join(", ")})`, edits);
}

function remove(id: EntryId, plan: Plan, today: IsoDate, data: Data): Planned {
	const found = upcoming(plan, id, today);
	if (!found) return said(`Nothing to remove. ${notThere(id)}`);
	const { meal, date } = found;
	const lost =
		!isItem(meal) && meal.changes?.length
			? "\nIts ingredient changes went with it: adding the recipe again doesn't bring them back by itself."
			: "";
	return said(`Removed: ${mealLine(meal, date, data)}${lost}`, [{ do: "remove", ids: [id] }]);
}

/** All of the changes or, if one can't be made, none. */
function changeMeal(
	{ meal: id, changes }: Extract<Wanted, { do: "changeMeal" }>,
	shared: Shared,
	today: IsoDate,
	data: Data,
): Planned {
	const found = upcoming(shared.plan, id, today);
	if (!found) return refused(`Nothing was changed. ${notThere(id)}`);
	const { meal, date } = found;
	if (isItem(meal)) return refused("Nothing was changed: an extra has no ingredients.");
	const recipe = data.recipeById.get(meal.recipe);
	if (!recipe) return refused(`Nothing was changed. ${nameMeal(meal, data)}`);

	const { edits, problems } = editsForMeal(changes, shared.plan, meal, recipe, data);
	if (problems.length > 0) {
		const { lines, skipped } = applyChanges(recipe, meal.changes, data.dictionary);
		return refused(
			[
				"Nothing was changed.",
				...new Set(problems),
				`This meal has: ${lines.map((line) => describePlanned(line, meal, recipe)).join(", ")}.`,
				...(skipped.length > 0 ? [`Left out: ${skipped.map(({ name }) => name).join(", ")}.`] : []),
			].join("\n"),
		);
	}
	const changed = findMeal(edits.reduce(applyEdit, shared).plan, id)?.meal;
	const after = changed && !isItem(changed) ? changed : meal;
	const loose = applyChanges(recipe, after.changes, data.dictionary).lines.filter(
		(line) => line.change && (line.free || line.aside),
	);
	const note =
		loose.length > 0
			? `\nOn the grocery list as written, not added up with the rest: ${loose.map((line) => describePlanned(line, after, recipe)).join(", ")}`
			: "";
	return said(
		`${edits.length === 0 ? "Already so" : "Changed"}: ${mealLine(after, date, data)}${note}`,
		edits,
	);
}

/** Each is on the list by itself once: asked for again, it gets the quantity it should have. */
function addGroceries(
	items: readonly WantedGrocery[],
	shared: Shared,
	today: IsoDate,
	data: Data,
	newId: () => EntryId,
): Planned {
	const lines: string[] = [];
	const edits: Edit[] = [];
	let after = shared;
	for (const { name, quantity: text } of items) {
		const quantity = readQuantity(text);
		const item = toExtra({ name, quantity }, null, data.dictionary);
		const key = lineKey(item, data.dictionary);
		const there = extrasOn(after.plan, key, data);
		const was = lineOf(there, today, data);
		const wanted = lineOf([{ id: "", item }], today, data);
		if (!wanted) continue; // an empty name, which the tool doesn't take
		const needed = alsoNeeded(after.plan, key, today, data);
		if (was && (quantity === null || sameQuantity(was, wanted))) {
			lines.push(`Already on the list: ${describeLine(was)}${needed}`);
			continue;
		}
		const more: Edit[] = [
			...(was ? [{ do: "remove", ids: there.map(({ id }) => id) } as const] : []),
			{ do: "addExtra", id: newId(), item },
		];
		edits.push(...more);
		after = more.reduce(applyEdit, after);
		const before = was ? ` (was ${formatLineQuantity(was) || "without a quantity"})` : "";
		lines.push(`${was ? "Changed" : "Added"}: ${describeLine(wanted)}${before}${needed}`);
	}
	return said(lines.join("\n"), edits);
}

function removeGrocery(name: string, { plan }: Shared, today: IsoDate, data: Data): Planned {
	const key = lineKey({ kind: "custom", name, quantity: null }, data.dictionary);
	const there = extrasOn(plan, key, data);
	const line = lineOf(there, today, data);
	if (line)
		return said(`Removed: ${describeLine(line)}${alsoNeeded(plan, key, today, data)}`, [
			{ do: "remove", ids: there.map(({ id }) => id) },
		]);

	const needs = mealNeeds(plan, {}, today, data);
	const meals = plannedDates(plan).flatMap((date) =>
		day(plan, date).flatMap((meal) => {
			const need = needs.get(meal.id)?.find(({ own }) => own.key === key);
			return need ? [`- ${describeLine(need.own)} for ${mealLine(meal, date, data)}`] : [];
		}),
	);
	if (meals.length > 0)
		return refused(
			[
				"Nothing was removed: it is on the list only because the plan needs it.",
				...meals,
				"An extra on a day goes with remove_meal. An ingredient of a meal is left out with change_meal; that it is at home is marked in the app.",
			].join("\n"),
		);
	const loose = [...linesByKey({ dates: {}, extras: plan.extras }, today, today, data).values()];
	const have = loose.length > 0 ? loose.map(({ name }) => name).join(", ") : "nothing";
	return said(`Nothing to remove: "${name}" is not on the list. For no day there is: ${have}.`);
}

/** The items for no day that are on this line of the list. */
const extrasOn = (plan: Plan, key: string, data: Data): ExtraEntry[] =>
	plan.extras.filter(({ item }) => lineKey(item, data.dictionary) === key);

/** They as one line, if there are any. */
const lineOf = (extras: ExtraEntry[], today: IsoDate, data: Data): GroceryLine | undefined =>
	[...linesByKey({ dates: {}, extras }, today, today, data).values()][0];

/** Whether two lines ask for as much, however it was written: 1 l is 1000 ml. */
const sameQuantity = (a: GroceryLine, b: GroceryLine) =>
	JSON.stringify(quantitiesOf(a)) === JSON.stringify(quantitiesOf(b));

/** What the plan needs of the same thing, bought or not: that is on the list besides. */
function alsoNeeded(plan: Plan, key: string, today: IsoDate, data: Data): string {
	const days = linesByKey({ ...plan, extras: [] }, today, rangeEnd("all", plan, today), data);
	const line = days.get(key);
	return line ? ` · the plan needs it too: ${describeLine(line)}` : "";
}

/** "Lasagna, serves 6 · Tue 29 Dec 2026 (2026-12-29) · id 3f9a". */
const mealLine = (meal: MealEntry, date: IsoDate, data: Data) =>
	`${nameMeal(meal, data)} · ${formatFullDate(date)} · id ${meal.id}`;

const sameRecipe = (plan: Plan, date: IsoDate, recipe: string) =>
	day(plan, date).find((meal) => !isItem(meal) && meal.recipe === recipe);

/** A meal from today on. Past days are still in the plan, but nobody sees them. */
function upcoming(plan: Plan, id: EntryId, today: IsoDate) {
	const found = findMeal(plan, id);
	return found && found.date >= today ? found : null;
}
const notThere = (id: EntryId) =>
	`No meal from today on has the id "${id}": it was removed, or its day has passed. get_week has the ids.`;

type Day = { ok: true; value: IsoDate } | { ok: false; problem: string };

function readDay(text: string, today: IsoDate): Day {
	const wanted = text.trim().toLowerCase();
	const date = wanted === "today" ? today : wanted === "tomorrow" ? addDays(today, 1) : text.trim();
	const last = addDays(today, MAX_DAYS_AHEAD);
	const problem = !isIsoDate(date)
		? `"${text}" is not a day: write it like ${today}, or "today" or "tomorrow".`
		: date < today
			? `${formatFullDate(date)} has passed: today is ${formatFullDate(today)}.`
			: date > last
				? `${formatFullDate(date)} is too far ahead: the last day possible is ${formatFullDate(last)}.`
				: null;
	return problem === null ? { ok: true, value: date } : { ok: false, problem };
}
