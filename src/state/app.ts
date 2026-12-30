/**
 * The running app's state: the store, created once from what this
 * phone has stored, kept in storage as it changes, and kept on today's date.
 * What connects it to the household's server is sync.ts.
 * Components read it with `useApp` and `useGrocery`.
 */
import { useMemo } from "react";
import { useStore } from "zustand";
import { DATA } from "../dataset";
import { type CookingView, viewCooking } from "../lib/cooking";
import type { Recipe } from "../lib/data";
import { type IsoDate, localIsoDate } from "../lib/dates";
import { filterRecipes, type RecipeQuery, sortRecipes } from "../lib/filters";
import { type GroceryAisle, progress } from "../lib/grocery";
import { likedBy } from "../lib/hearts";
import { cookedBefore, lastCooked } from "../lib/history";
import { mealNeeds, type Need } from "../lib/needs";
import { withOwn } from "../lib/own";
import { type EntryId, recipeDates } from "../lib/plan";
import { NOTHING_STORED } from "../lib/stored";
import { NO_TICKS } from "../lib/ticks";
import { newId } from "./newId";
import { browserStorage, loadOwn, loadStored, saveOwn, saveStored } from "./storage";
import { type AppState, createAppStore, groceryList } from "./store";

const storage = browserStorage();
const today = localIsoDate(new Date());

/** Read first: the plan may name an ingredient of the household's own. */
const own = loadOwn(storage);
const { dictionary } = withOwn(DATA, own).data;

export const store = createAppStore(
	DATA,
	today,
	loadStored(storage, today, dictionary) ?? NOTHING_STORED,
	newId,
	own,
);

/** What the server last sent and what it still has to get, not what is shown: that follows from them. */
const save = ({
	base,
	waiting,
	grocery,
	cooked,
	household,
	you,
	people,
	reset,
	dropped,
}: AppState) =>
	saveStored(storage, {
		plan: base.plan,
		grocery: { ticks: base.ticks, range: grocery.range },
		waiting,
		purchases: base.purchases,
		...(base.cooking ? { cooking: base.cooking } : {}),
		...(base.hearts ? { hearts: base.hearts } : {}),
		cooked,
		...(household === null ? {} : { household }),
		...(you === null ? {} : { you }),
		people,
		reset,
		dropped,
	});
save(store.getState());
store.subscribe((state, before) => {
	if (state.own !== before.own) saveOwn(storage, state.own);
	save(state);
});

// The page was left open overnight: when it is looked at again, past days drop off.
document.addEventListener("visibilitychange", () => {
	if (document.visibilityState !== "visible") return;
	const now = localIsoDate(new Date());
	if (now !== store.getState().today) store.getState().setToday(now);
});

export function useApp<T>(selector: (state: AppState) => T): T {
	return useStore(store, selector);
}

/** The grocery list for the current plan and range, and how much of it is left to buy. */
export function useGrocery(): { aisles: GroceryAisle[]; left: number; total: number } {
	const plan = useApp((s) => s.plan);
	const grocery = useApp((s) => s.grocery);
	const today = useApp((s) => s.today);
	const data = useApp((s) => s.data);
	// A tick changes `grocery` but not the list: the lines stay the same objects,
	// so only the ticked row re-renders.
	const range = grocery.range;
	const aisles = useMemo(
		() => groceryList({ plan, grocery: { ticks: NO_TICKS, range }, today }, data),
		[plan, range, today, data],
	);
	const { ticks } = grocery;
	return useMemo(() => ({ aisles, ...progress(aisles, ticks) }), [aisles, ticks]);
}

/** The day each recipe was last cooked: the last two weeks are still in the household's plan. */
export function useLastCooked(): ReadonlyMap<string, IsoDate> {
	const cooked = useApp((s) => s.cooked);
	const plan = useApp((s) => s.base.plan);
	const today = useApp((s) => s.today);
	const data = useApp((s) => s.data);
	return useMemo(
		() => lastCooked(cookedBefore(plan, today, data), cooked),
		[cooked, plan, today, data],
	);
}

/** The recipes that fit the search and the filters, in the order asked for. */
export function useFound(recipes: readonly Recipe[], query: RecipeQuery): Recipe[] {
	const plan = useApp((s) => s.plan);
	const hearts = useApp((s) => s.hearts);
	const people = useApp((s) => s.people);
	const cooked = useLastCooked();
	return useMemo(() => {
		const likes = (recipe: string) => likedBy(hearts, recipe, people).length;
		const by = { likes, cooked, planned: recipeDates(plan) };
		return sortRecipes(filterRecipes(recipes, query), query.sort, by);
	}, [recipes, query, plan, hearts, people, cooked]);
}

/** The dish being cooked, with the changes of the meal it is for; `null` without one, or if it is unknown. */
export function useCookingView(): CookingView | null {
	const cooking = useApp((s) => s.cooking);
	const plan = useApp((s) => s.plan);
	const past = useApp((s) => s.base.plan);
	const data = useApp((s) => s.data);
	return useMemo(
		() => cooking && viewCooking(cooking, [plan, past], data),
		[cooking, plan, past, data],
	);
}

/** What each planned meal still needs. Whatever days this phone's list covers. */
export function useNeeds(): ReadonlyMap<EntryId, readonly Need[]> {
	const plan = useApp((s) => s.plan);
	const ticks = useApp((s) => s.grocery.ticks);
	const today = useApp((s) => s.today);
	const data = useApp((s) => s.data);
	return useMemo(() => mealNeeds(plan, ticks, today, data), [plan, ticks, today, data]);
}

/** How much of the whole plan, extras too, is left to buy. */
export function usePlanProgress(): { left: number; total: number } {
	const plan = useApp((s) => s.plan);
	const ticks = useApp((s) => s.grocery.ticks);
	const today = useApp((s) => s.today);
	const data = useApp((s) => s.data);
	return useMemo(
		() => progress(groceryList({ plan, grocery: { ticks, range: "all" }, today }, data), ticks),
		[plan, ticks, today, data],
	);
}
