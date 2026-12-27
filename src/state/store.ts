/**
 * The one store: the plan, this device's grocery state, and "today". Every
 * action goes through src/lib and then settles the state: past days drop off
 * the plan and ticks that no longer hold are dropped (REWRITE_PLAN §5.5, §5.6).
 */
import { createStore } from "zustand/vanilla";
import { withChange, withoutChange } from "../lib/changes";
import type { Data } from "../lib/data";
import type { IsoDate } from "../lib/dates";
import {
	aggregate,
	clearChecked,
	type GroceryAisle,
	type GroceryLine,
	type GroceryRange,
	type GroceryState,
	pruneChecked,
	rangeEnd,
	toggleChecked,
} from "../lib/grocery";
import {
	addExtra,
	addItem,
	addMeal,
	clearMeals,
	dropBefore,
	EMPTY_PLAN,
	type EntryId,
	type Extra,
	findMeal,
	isItem,
	isRelated,
	type MealChange,
	moveMeal,
	type Plan,
	removeExtra,
	removeMeal,
	setChanges,
	setItem,
	setServings,
	withOwnServings,
} from "../lib/plan";
import { MAX_SERVINGS } from "../lib/planCodec";
import type { StoredState } from "../lib/stored";

export type AppState = {
	today: IsoDate;
	plan: Plan;
	grocery: GroceryState;

	/**
	 * Replace the whole plan (a link was opened). The ticks are kept for a newer
	 * version of the same plan and cleared for an unrelated one.
	 */
	loadPlan: (plan: Plan) => void;
	/** The date changed while the app was open. */
	setToday: (today: IsoDate) => void;
	/** `servings` absent: the recipe's own. */
	addMeal: (date: IsoDate, recipe: string, servings?: number) => void;
	/** An ingredient on a day, without a recipe; `buy` puts it on the grocery list too. */
	addItem: (date: IsoDate, item: Extra, buy: boolean) => void;
	/** Change a day's ingredient: how much of it, or whether it is on the grocery list. */
	setItem: (id: EntryId, change: { item?: Extra; buy?: boolean }) => void;
	/** Change one ingredient of a planned recipe, for that meal only (replaces any earlier change to it). */
	changeMeal: (id: EntryId, change: MealChange) => void;
	/** Put one ingredient of a planned recipe back to the recipe's own. */
	resetChange: (id: EntryId, key: string) => void;
	removeMeal: (id: EntryId) => void;
	/** Put a meal on a day (its own one too), at a position among the others or at the end. */
	moveMeal: (id: EntryId, to: IsoDate, toIndex?: number) => void;
	setServings: (id: EntryId, servings: number) => void;
	/** "meals" keeps the extras; "everything" clears them too. Both clear the ticks. */
	clearPlan: (what: "meals" | "everything") => void;
	addExtra: (extra: Extra) => void;
	removeExtra: (id: EntryId) => void;
	toggleTick: (line: GroceryLine) => void;
	setRange: (range: GroceryRange) => void;
};

/** The grocery list for a state: its plan, from today to the end of its range. */
export function groceryList(
	state: Pick<AppState, "plan" | "grocery" | "today">,
	data: Data,
): GroceryAisle[] {
	const { plan, grocery, today } = state;
	return aggregate(plan, today, rangeEnd(grocery.range, plan, today), data);
}

/** Servings as the steppers allow them: a whole number from 1 to MAX_SERVINGS. */
export function clampServings(servings: number): number {
	return Math.min(MAX_SERVINGS, Math.max(1, Math.round(servings)));
}

/** `newId` names each meal and extra that is added. */
export function createAppStore(
	data: Data,
	today: IsoDate,
	initial: StoredState,
	newId: () => EntryId,
) {
	const servingsOf = (recipe: string) => data.recipeById.get(recipe)?.servings;
	const ownServings = (plan: Plan) => withOwnServings(plan, servingsOf);
	type Core = Pick<AppState, "today" | "plan" | "grocery">;

	/** Drop past days, then the ticks that no longer hold. */
	const settle = (core: Core): Core => {
		const plan = dropBefore(core.plan, core.today);
		const grocery = pruneChecked(core.grocery, groceryList({ ...core, plan }, data));
		return { today: core.today, plan, grocery };
	};

	return createStore<AppState>()((set, get) => {
		const core = (): Core => {
			const { today, plan, grocery } = get();
			return { today, plan, grocery };
		};
		const update = (change: (core: Core) => Partial<Core>) =>
			set((state) => settle({ ...core(), ...change(state) }));
		const updatePlan = (change: (plan: Plan) => Plan) =>
			update((state) => ({ plan: change(state.plan) }));

		return {
			...settle({ today, plan: ownServings(initial.plan), grocery: initial.grocery }),

			loadPlan: (plan) =>
				update((state) => ({
					plan: ownServings(plan),
					grocery: isRelated(state.plan, plan) ? state.grocery : clearChecked(state.grocery),
				})),
			setToday: (next) => update(() => ({ today: next })),
			addMeal: (date, recipe, servings) =>
				updatePlan((plan) =>
					addMeal(
						plan,
						date,
						newId(),
						recipe,
						servings === undefined ? undefined : clampServings(servings),
						servingsOf(recipe),
					),
				),
			addItem: (date, item, buy) => updatePlan((plan) => addItem(plan, date, newId(), item, buy)),
			setItem: (id, change) => updatePlan((plan) => setItem(plan, id, change)),
			changeMeal: (id, change) =>
				updatePlan((plan) => {
					const meal = findMeal(plan, id)?.meal;
					if (!meal || isItem(meal)) return plan;
					return setChanges(plan, id, withChange(meal.changes, change));
				}),
			resetChange: (id, key) =>
				updatePlan((plan) => {
					const meal = findMeal(plan, id)?.meal;
					if (!meal || isItem(meal)) return plan;
					return setChanges(plan, id, withoutChange(meal.changes, key));
				}),
			removeMeal: (id) => updatePlan((plan) => removeMeal(plan, id)),
			moveMeal: (id, to, toIndex) => updatePlan((plan) => moveMeal(plan, id, to, toIndex)),
			setServings: (id, servings) =>
				updatePlan((plan) => {
					const meal = findMeal(plan, id)?.meal;
					const own = !meal || isItem(meal) ? undefined : servingsOf(meal.recipe);
					return setServings(plan, id, clampServings(servings), own);
				}),
			clearPlan: (what) =>
				update((state) => ({
					plan: what === "everything" ? EMPTY_PLAN : clearMeals(state.plan),
					grocery: clearChecked(state.grocery),
				})),
			addExtra: (extra) => updatePlan((plan) => addExtra(plan, newId(), extra)),
			removeExtra: (id) => updatePlan((plan) => removeExtra(plan, id)),
			toggleTick: (line) => update((state) => ({ grocery: toggleChecked(state.grocery, line) })),
			setRange: (range) => update((state) => ({ grocery: { ...state.grocery, range } })),
		};
	});
}

export type AppStore = ReturnType<typeof createAppStore>;
