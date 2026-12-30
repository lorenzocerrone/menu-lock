/**
 * The one store: the plan and the ticks the household shares, the days this
 * phone's grocery list covers, and "today".
 *
 * What is shared changes only through the edits of src/lib/edits.ts. The store
 * keeps what the server last sent (`base`) and this phone's changes that it
 * doesn't have yet (`waiting`); `plan` and the ticks shown are the one with the
 * other on top. So a change shows at once, with or without a connection, and
 * nothing the other phone did meanwhile is lost. Sending is in sync.ts.
 */
import { createStore } from "zustand/vanilla";
import { withServings } from "../lib/changes";
import {
	type Cooking,
	endAfter,
	markStep,
	movedEnd,
	type Timer,
	viewCooking,
} from "../lib/cooking";
import type { Data } from "../lib/data";
import type { IsoDate } from "../lib/dates";
import type { Edit, Shared } from "../lib/edits";
import {
	aggregate,
	type GroceryAisle,
	type GroceryLine,
	type GroceryRange,
	type GroceryState,
	rangeEnd,
} from "../lib/grocery";
import { type Hearts, type Names, NO_HEARTS } from "../lib/hearts";
import type { CookedOn } from "../lib/history";
import {
	applyBatch,
	rebuild,
	type ServerMessage,
	settle,
	type WaitingBatch,
} from "../lib/household";
import { type Mark, NO_OWN, type Own, readOwn, withOwn } from "../lib/own";
import {
	dropBefore,
	type EntryId,
	type Extra,
	entries,
	findMeal,
	isItem,
	type MealChange,
	type Plan,
} from "../lib/plan";
import { MAX_SERVINGS } from "../lib/planCodec";
import { bringBack, clearLine, NO_PURCHASES, type Purchase } from "../lib/purchases";
import type { StoredState } from "../lib/stored";

export type AppState = {
	/** The recipes and ingredients everything here is about: the shared ones with `own` over them. */
	data: Data;
	/** The household's own recipes and ingredients, as the server last sent them. */
	own: Own;
	/** What a recipe's page says about where it comes from, by recipe (own.ts). */
	marks: ReadonlyMap<string, Mark>;
	today: IsoDate;
	plan: Plan;
	grocery: GroceryState;
	/** What was bought today. */
	purchases: readonly Purchase[];
	/** What is being cooked, on every screen of the household. */
	cooking: Cooking | null;
	/** Who likes which recipe, by id. */
	hearts: Hearts;
	/** The day each recipe was last cooked, of what is no longer in the plan (`useLastCooked` has all). */
	cooked: CookedOn;
	/** What the household is called, once the server has said. */
	household: string | null;
	/** The server says that nothing was ever planned or put on the list here. */
	unused: boolean;
	/** The id of whose phone this is, once the server has said; and what everyone is called. */
	you: string | null;
	people: Names;

	/** The household's state as the server last sent it. */
	base: Shared;
	/** This phone's changes that the server doesn't have yet, oldest first. */
	waiting: WaitingBatch[];
	/** The last time everything was erased, as far as this phone knows; "" for never. */
	reset: string;
	/** How many of this phone's changes a reset took before the server had them, until that was seen. */
	dropped: number;
	/** That was seen. */
	seenDropped: () => void;

	/** Something arrived from the server. */
	receive: (message: ServerMessage) => void;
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
	/**
	 * A line is bought, or (`have`) at home already. What the plan's days need stays,
	 * struck through; extras on no day leave, and then this returns the way back.
	 * With `upTo`, only for what the days up to that one need: a meal's own shopping
	 * (`Need.upTo` is the line), which leaves the extras on no day alone.
	 */
	clearLine: (line: GroceryLine, how: "bought" | "have", upTo?: IsoDate) => (() => void) | null;
	/** A struck-through line is needed after all. */
	bringBack: (line: GroceryLine) => void;
	setRange: (range: GroceryRange) => void;

	/** Cook a recipe, in place of what is being cooked. `meal`: the planned one it is for. */
	startCooking: (recipe: string, servings: number, meal?: EntryId) => void;
	/** Go on with what was finished by mistake. */
	resumeCooking: (cooking: Cooking) => void;
	/** 0 is getting everything out. */
	goToStep: (step: number) => void;
	/** Say that a step is done, or isn't after all. */
	markStep: (step: number, done: boolean) => void;
	/** Start a timer for so many minutes from `now`, in place of one with that name. */
	startTimer: (name: string, minutes: number, now: number) => void;
	/** So many minutes more, or fewer. */
	moveTimer: (timer: Timer, minutes: number, now: number) => void;
	clearTimer: (name: string) => void;
	finishCooking: () => void;

	/** Whether this person likes a recipe. Does nothing while `you` isn't known. */
	setHeart: (recipe: string, on: boolean) => void;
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

/**
 * `shared` are the recipes of every household, `own` those of this one that the phone has kept.
 * `newId` names each meal and extra that is added, and each change that is sent.
 */
export function createAppStore(
	shared: Data,
	today: IsoDate,
	initial: StoredState,
	newId: () => EntryId,
	own: Own = NO_OWN,
) {
	type Core = Pick<
		AppState,
		"data" | "today" | "base" | "waiting" | "plan" | "grocery" | "purchases" | "cooking" | "hearts"
	>;

	/** Work out what is shown. What didn't change stays the same object, so nothing redraws for it. */
	const show = (core: Core): Core => {
		const { data, base, waiting, today, plan, grocery, purchases, cooking, hearts } = core;
		const next = waiting.reduce(
			(shared, batch) => applyBatch(shared, batch, today, data),
			settle(base, today, data),
		);
		const shown = dropBefore(next.plan, today);
		return {
			...core,
			plan: sameJson(plan, shown) ? plan : shown,
			grocery: sameJson(grocery.ticks, next.ticks) ? grocery : { ...grocery, ticks: next.ticks },
			purchases: sameJson(purchases, next.purchases) ? purchases : next.purchases,
			cooking: sameJson(cooking, next.cooking ?? null) ? cooking : (next.cooking ?? null),
			hearts: sameJson(hearts, next.hearts ?? NO_HEARTS) ? hearts : (next.hearts ?? NO_HEARTS),
		};
	};

	return createStore<AppState>()((set, get) => {
		/** Everything the household shares changes through here. */
		const edit = (...edits: Edit[]) =>
			set(({ data, plan, grocery, purchases, cooking, hearts, waiting, today }) => {
				const before = {
					plan,
					ticks: grocery.ticks,
					purchases,
					...(cooking ? { cooking } : {}),
					hearts,
				};
				const batch = { id: newId(), edits };
				const after = applyBatch(before, batch, today, data);
				if (after === before) return {}; // nothing to tell anyone
				return {
					waiting: [...waiting, batch],
					plan: after.plan,
					purchases: after.purchases,
					cooking: after.cooking ?? null,
					hearts: after.hearts ?? NO_HEARTS,
					grocery: after.ticks === grocery.ticks ? grocery : { ...grocery, ticks: after.ticks },
				};
			});
		/** Servings as an edit says them: `null` when they are the recipe's own. */
		const wanted = (recipe: string, servings: number) => {
			const n = clampServings(servings);
			return n === get().data.recipeById.get(recipe)?.servings ? null : n;
		};

		/** Changes to what is being cooked, by its id: none if it is another dish by the time they arrive. */
		const cook = (change: (cooking: Cooking) => Edit) => {
			const { cooking } = get();
			if (cooking) edit(change(cooking));
		};

		const { plan, grocery, waiting, purchases, cooking, hearts, reset = "", dropped = 0 } = initial;
		const base = {
			plan,
			ticks: grocery.ticks,
			purchases,
			...(cooking ? { cooking } : {}),
			...(hearts ? { hearts } : {}),
		};
		const { data, marks } = withOwn(shared, own);
		return {
			own,
			marks,
			reset,
			dropped,
			cooked: initial.cooked ?? {},
			household: initial.household ?? null,
			unused: false,
			you: initial.you ?? null,
			people: initial.people ?? {},
			seenDropped: () => set({ dropped: 0 }),
			...show({
				data,
				today,
				base,
				waiting,
				plan,
				grocery,
				purchases,
				cooking: cooking ?? null,
				hearts: hearts ?? NO_HEARTS,
			}),

			receive: (message) =>
				set((state) => {
					if (message.type === "refused") {
						const waiting = state.waiting.filter((batch) => batch.id !== message.id);
						return show({ ...state, waiting });
					}
					const { rev, plan, ticks, purchases = NO_PURCHASES, cooking, hearts, done } = message;
					const { you = state.you, people = state.people, cooked = {} } = message;
					const sent = message.recipes && readOwn(message.recipes);
					const own = sent && sent.rev !== state.own.rev ? sent : state.own;
					// Before the plan is read, which may name what is new.
					const { data, marks } = own === state.own ? state : withOwn(shared, own);
					let waiting = state.waiting.filter((batch) => batch.id !== done);
					// Everything was erased since: what was changed before that is not for what there is now.
					const { reset = state.reset } = message;
					const dropped = reset === state.reset ? 0 : waiting.length;
					if (dropped > 0) waiting = [];
					// Nobody has shared anything yet: this phone's plan is the household's.
					const mine = rev === 0 ? rebuild(upcoming(state.base, state.today, data)) : [];
					if (mine.length > 0) waiting = [{ id: newId(), edits: mine, first: true }, ...waiting];
					if (waiting.length === state.waiting.length) waiting = state.waiting;
					return {
						...show({
							...state,
							data,
							base: {
								plan,
								ticks,
								purchases,
								...(cooking ? { cooking } : {}),
								...(hearts ? { hearts } : {}),
							},
							waiting,
						}),
						own,
						marks,
						cooked: sameJson(state.cooked, cooked) ? state.cooked : cooked,
						household: message.household?.name ?? state.household,
						unused: rev === 0,
						you,
						people,
						reset,
						dropped: state.dropped + dropped,
					};
				}),
			setToday: (today) => set((state) => show({ ...state, today })),
			addMeal: (date, recipe, servings) => {
				const n = servings === undefined ? null : wanted(recipe, servings);
				const meal = { do: "addMeal", id: newId(), date, recipe } as const;
				edit(n === null ? meal : { ...meal, servings: n });
			},
			addItem: (date, item, buy) => edit({ do: "addItem", id: newId(), date, item, buy }),
			setItem: (id, change) => edit({ do: "setItem", id, ...change }),
			changeMeal: (id, change) => {
				const { plan, data } = get();
				const meal = findMeal(plan, id)?.meal;
				const recipe = meal && !isItem(meal) ? data.recipeById.get(meal.recipe) : undefined;
				edit({
					do: "changeMeal",
					id,
					change: recipe ? withServings(change, recipe.servings) : change,
				});
			},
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
			clearLine: (line, how, upTo) => {
				const { data, plan, grocery, today } = get();
				const { edits, undo, removed } = clearLine(
					{ plan: upTo ? { ...plan, extras: [] } : plan, ticks: grocery.ticks },
					line,
					today,
					upTo ?? rangeEnd(grocery.range, plan, today),
					data,
					how === "bought" ? { id: newId(), date: today } : null,
				);
				if (edits.length === 0) return null; // the other phone was quicker
				edit(...edits);
				return removed.length > 0 ? () => edit(...undo) : null;
			},
			bringBack: ({ key }) => edit(...bringBack(get().purchases, key, get().today)),
			setRange: (range) => set(({ grocery }) => ({ grocery: { ...grocery, range } })),
			startCooking: (recipe, servings, meal) =>
				edit({
					do: "cook",
					cooking: {
						id: newId(),
						date: get().today,
						recipe,
						...(meal === undefined ? {} : { meal }),
						servings: clampServings(servings),
						step: 0,
						timers: [],
					},
				}),
			resumeCooking: (cooking) => edit({ do: "cook", cooking }),
			goToStep: (step) => cook(({ id }) => ({ do: "goToStep", id, step })),
			markStep: (step, done) => {
				const { cooking, data } = get();
				const view = cooking && viewCooking(cooking, [], data);
				if (view) edit(...markStep(cooking, view, step, done));
			},
			startTimer: (name, minutes, now) =>
				cook(({ id }) => ({ do: "setTimer", id, timer: { name, ends: endAfter(minutes, now) } })),
			moveTimer: (timer, minutes, now) =>
				cook(({ id }) => ({
					do: "setTimer",
					id,
					timer: { name: timer.name, ends: movedEnd(timer, minutes, now) },
				})),
			clearTimer: (name) => cook(({ id }) => ({ do: "clearTimer", id, name })),
			finishCooking: () => cook(({ id }) => ({ do: "finishCooking", id })),
			setHeart: (recipe, on) => {
				const { you } = get();
				if (you !== null) edit({ do: "heart", recipe, person: you, on });
			},
		};
	});
}

/** What there is from today on. */
const upcoming = (shared: Shared, today: IsoDate, data: Data): Shared => {
	const settled = settle(shared, today, data);
	return { ...settled, plan: dropBefore(settled.plan, today) };
};

/** Plain data that says the same thing. */
const sameJson = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

export type AppStore = ReturnType<typeof createAppStore>;
