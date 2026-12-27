/**
 * The one store: the plan, this device's grocery state, and "today". Every
 * action goes through src/lib and then settles the state: past days drop off
 * the plan, and the ticks of what nothing needs any more. What the household shares changes only
 * through the edits of src/lib/edits.ts.
 */
import { createStore } from "zustand/vanilla";
import type { Data } from "../lib/data";
import type { IsoDate } from "../lib/dates";
import { applyEdit, type Edit } from "../lib/edits";
import {
	aggregate,
	allLines,
	type GroceryAisle,
	type GroceryLine,
	type GroceryRange,
	type GroceryState,
	rangeEnd,
} from "../lib/grocery";
import {
	dropBefore,
	type EntryId,
	type Extra,
	entries,
	findMeal,
	isItem,
	isRelated,
	type MealChange,
	type Plan,
	withOwnServings,
} from "../lib/plan";
import { MAX_SERVINGS } from "../lib/planCodec";
import type { StoredState } from "../lib/stored";
import { isTicked, NO_TICKS, pruneTicks, quantitiesOf } from "../lib/ticks";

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

	/** Drop past days, then the ticks of what nothing needs any more, whatever the range. */
	const settle = (core: Core): Core => {
		const plan = dropBefore(core.plan, core.today);
		const everything = aggregate(plan, core.today, rangeEnd("all", plan, core.today), data);
		const ticks = pruneTicks(core.grocery.ticks, allLines(everything));
		const grocery = ticks === core.grocery.ticks ? core.grocery : { ...core.grocery, ticks };
		return { today: core.today, plan, grocery };
	};

	return createStore<AppState>()((set, get) => {
		const core = (): Core => {
			const { today, plan, grocery } = get();
			return { today, plan, grocery };
		};
		const update = (change: (core: Core) => Partial<Core>) =>
			set((state) => settle({ ...core(), ...change(state) }));
		/** Everything the household shares changes through here. */
		const edit = (...edits: Edit[]) =>
			update(({ plan, grocery }) => {
				const next = edits.reduce(applyEdit, { plan, ticks: grocery.ticks });
				return {
					plan: next.plan,
					grocery: next.ticks === grocery.ticks ? grocery : { ...grocery, ticks: next.ticks },
				};
			});
		/** Servings as an edit says them: `null` when they are the recipe's own. */
		const wanted = (recipe: string, servings: number) => {
			const n = clampServings(servings);
			return n === servingsOf(recipe) ? null : n;
		};

		return {
			...settle({ today, plan: ownServings(initial.plan), grocery: initial.grocery }),

			loadPlan: (next) =>
				update(({ plan, grocery }) => ({
					plan: ownServings(next),
					grocery: isRelated(plan, next) ? grocery : { ...grocery, ticks: NO_TICKS },
				})),
			setToday: (next) => update(() => ({ today: next })),
			addMeal: (date, recipe, servings) => {
				const n = servings === undefined ? null : wanted(recipe, servings);
				const meal = { do: "addMeal", id: newId(), date, recipe } as const;
				edit(n === null ? meal : { ...meal, servings: n });
			},
			addItem: (date, item, buy) => edit({ do: "addItem", id: newId(), date, item, buy }),
			setItem: (id, change) => edit({ do: "setItem", id, ...change }),
			changeMeal: (id, change) => edit({ do: "changeMeal", id, change }),
			resetChange: (id, key) => edit({ do: "resetChange", id, key }),
			removeMeal: (id) => edit({ do: "remove", ids: [id] }),
			moveMeal: (id, date, index) =>
				edit(
					index === undefined ? { do: "moveMeal", id, date } : { do: "moveMeal", id, date, index },
				),
			setServings: (id, servings) => {
				const meal = findMeal(get().plan, id)?.meal;
				if (!meal || isItem(meal)) return;
				edit({ do: "setServings", id, servings: wanted(meal.recipe, servings) });
			},
			clearPlan: (what) => {
				// What is there now, by id: a meal someone else is adding meanwhile stays.
				const { plan, grocery } = get();
				const ids = [...entries(plan), ...(what === "everything" ? plan.extras : [])];
				edit(
					{ do: "remove", ids: ids.map((entry) => entry.id) },
					...Object.keys(grocery.ticks).map((key): Edit => ({ do: "untick", key })),
				);
			},
			addExtra: (item) => edit({ do: "addExtra", id: newId(), item }),
			removeExtra: (id) => edit({ do: "remove", ids: [id] }),
			toggleTick: (line) => {
				const { key } = line;
				edit(
					isTicked(get().grocery.ticks, line)
						? { do: "untick", key }
						: { do: "tick", key, quantities: quantitiesOf(line) },
				);
			},
			setRange: (range) => update((state) => ({ grocery: { ...state.grocery, range } })),
		};
	});
}

export type AppStore = ReturnType<typeof createAppStore>;
