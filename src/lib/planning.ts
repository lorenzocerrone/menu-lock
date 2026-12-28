/**
 * The changes an AI app can make to the plan (docs/ROADMAP.md, step P): what it
 * asks for becomes ordinary edits, or a reason why not. Asking for the same twice
 * is harmless, because an answer can get lost: a recipe goes on a day only once,
 * and a meal is told what to become. Decided against the state the edits are for,
 * so the server must do both in one step (worker/household.ts).
 */
import { type Answer, findRecipe, nameMeal, noSuchRecipe } from "./assistant";
import type { Data } from "./data";
import { addDays, type IsoDate, isIsoDate } from "./dates";
import { applyEdit, type Edit, type Shared } from "./edits";
import { formatFullDate, formatServes } from "./format";
import { day, type EntryId, findMeal, isItem, type MealEntry, type Plan } from "./plan";

/** One meal to add. `day` is a date, "today" or "tomorrow". */
export type WantedMeal = { recipe: string; day: string; servings?: number | undefined };

export type Wanted =
	| { do: "add"; meals: WantedMeal[] }
	| {
			do: "update";
			meal: EntryId;
			day?: string | undefined;
			servings?: number | undefined;
	  }
	| { do: "remove"; meal: EntryId };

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
			lines.push(`Not added, it is already there: ${line(there, date.value, data)}`);
			continue;
		}
		const id = newId();
		const meal = { do: "addMeal", id, date: date.value, recipe: recipe.id } as const;
		const edit =
			servings === undefined || servings === recipe.servings ? meal : { ...meal, servings };
		edits.push(edit);
		after = applyEdit(after, edit);
		const added = findMeal(after.plan, id);
		if (added) lines.push(`Added: ${line(added.meal, date.value, data)}`);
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
				`Nothing was changed: the recipe is already on that day: ${line(there, to.value, data)}`,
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
	const what = line(after, to.value, data);
	return said(edits.length === 0 ? `Already so: ${what}` : `${what} (${news.join(", ")})`, edits);
}

function remove(id: EntryId, plan: Plan, today: IsoDate, data: Data): Planned {
	const found = upcoming(plan, id, today);
	if (!found) return said(`Nothing to remove. ${notThere(id)}`);
	const { meal, date } = found;
	const lost =
		!isItem(meal) && meal.changes?.length
			? "\nIts ingredient changes went with it: adding the recipe again doesn't bring them back."
			: "";
	return said(`Removed: ${line(meal, date, data)}${lost}`, [{ do: "remove", ids: [id] }]);
}

/** "Lasagna, serves 6 · Tue 29 Dec 2026 (2026-12-29) · id 3f9a". */
const line = (meal: MealEntry, date: IsoDate, data: Data) =>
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
