/**
 * Everything a person can change that the household shares, as small messages:
 * what the shared list will send between phones (docs/ROADMAP.md, phase 2a).
 *
 * Each names what it changes by id and says what it becomes, never "the next
 * one" or "the other way round". So it means the same after someone else's
 * edits, and applying it twice in a row is the same as once. They are plain
 * JSON, and need neither the recipes nor today's date to be applied.
 */
import { withChange, withoutChange } from "./changes";
import type { IsoDate } from "./dates";
import {
	addExtra,
	addItem,
	addMeal,
	type EntryId,
	type Extra,
	findMeal,
	isItem,
	type MealChange,
	moveMeal,
	type Plan,
	removeExtra,
	removeMeal,
	setChanges,
	setItem,
	setServings,
} from "./plan";
import { type Quantities, type Ticks, tick, untick } from "./ticks";

/** What the household shares. The day range is each phone's own. */
export type Shared = { plan: Plan; ticks: Ticks };

export type Edit =
	/** `servings` absent: the recipe's own. */
	| { do: "addMeal"; id: EntryId; date: IsoDate; recipe: string; servings?: number }
	/** An extra on a day; `buy` puts it on the grocery list. */
	| { do: "addItem"; id: EntryId; date: IsoDate; item: Extra; buy: boolean }
	| { do: "addExtra"; id: EntryId; item: Extra }
	/** Meals and extras alike. */
	| { do: "remove"; ids: EntryId[] }
	/** To a day (its own one too): at a position among that day's others, or at the end. */
	| { do: "moveMeal"; id: EntryId; date: IsoDate; index?: number }
	/** `null`: the recipe's own. */
	| { do: "setServings"; id: EntryId; servings: number | null }
	| { do: "setItem"; id: EntryId; item?: Extra; buy?: boolean }
	/** Change one ingredient of a planned recipe (replaces any earlier change to it). */
	| { do: "changeMeal"; id: EntryId; change: MealChange }
	/** Put one ingredient back to the recipe's own. */
	| { do: "resetChange"; id: EntryId; key: string }
	/** Tick a grocery line, for the amounts it showed. */
	| { do: "tick"; key: string; quantities: Quantities }
	| { do: "untick"; key: string };

/** The state after an edit; the same one when it changes nothing. */
export function applyEdit(shared: Shared, edit: Edit): Shared {
	const plan = editPlan(shared.plan, edit);
	let { ticks } = shared;
	if (edit.do === "tick") ticks = tick(ticks, edit.key, edit.quantities);
	if (edit.do === "untick") ticks = untick(ticks, edit.key);
	return plan === shared.plan && ticks === shared.ticks ? shared : { plan, ticks };
}

function editPlan(plan: Plan, edit: Edit): Plan {
	switch (edit.do) {
		case "addMeal":
			return has(plan, edit.id)
				? plan
				: addMeal(plan, edit.date, edit.id, edit.recipe, edit.servings);
		case "addItem":
			return has(plan, edit.id) ? plan : addItem(plan, edit.date, edit.id, edit.item, edit.buy);
		case "addExtra":
			return has(plan, edit.id) ? plan : addExtra(plan, edit.id, edit.item);
		case "remove":
			return edit.ids.reduce((p, id) => removeExtra(removeMeal(p, id), id), plan);
		case "moveMeal":
			return moveMeal(plan, edit.id, edit.date, edit.index);
		case "setServings":
			return setServings(plan, edit.id, edit.servings ?? undefined);
		case "setItem":
			return setItem(plan, edit.id, edit);
		case "changeMeal":
			return editChanges(plan, edit.id, (changes) => withChange(changes, edit.change));
		case "resetChange":
			return editChanges(plan, edit.id, (changes) => withoutChange(changes, edit.key));
		case "tick":
		case "untick":
			return plan;
	}
}

const has = (plan: Plan, id: EntryId) =>
	findMeal(plan, id) !== null || plan.extras.some((extra) => extra.id === id);

function editChanges(
	plan: Plan,
	id: EntryId,
	edit: (changes: MealChange[] | undefined) => MealChange[],
): Plan {
	const meal = findMeal(plan, id)?.meal;
	return !meal || isItem(meal) ? plan : setChanges(plan, id, edit(meal.changes));
}
