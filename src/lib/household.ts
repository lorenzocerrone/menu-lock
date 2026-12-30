/**
 * The household's shared state and how it moves on: what the server does with
 * the changes a phone sends (docs/ROADMAP.md, phase 2a). Pure, so the phones
 * can work out the same thing while they wait or are offline.
 */
import { z } from "zod";
import { withAllServings } from "./changes";
import { type Cooking, isOver } from "./cooking";
import type { Data } from "./data";
import { addDays, daysUntil, type IsoDate, isIsoDate } from "./dates";
import { applyEdit, type Edit, editSchema, type Shared, same } from "./edits";
import { aggregate, allLines, lineKey, rangeEnd } from "./grocery";
import type { Hearts, Names } from "./hearts";
import { type CookedMeal, type CookedOn, cookedBefore } from "./history";
import type { Own } from "./own";
import { day, dropBefore, isItem, KEEP_PAST_DAYS, type Plan, plannedDates } from "./plan";
import { keepPurchases, type Purchase } from "./purchases";
import { covers, pruneTicks, type Ticks } from "./ticks";

/** The household that was there first. What doesn't say which household it is about is about this one. */
export const HOME = "home";

/** In the address of what the app asks for: the id of the household it shows. */
export const SHOWING = "household";

/**
 * Edits sent together. `id` is the batch's own: a phone that never heard back
 * sends the same batch again, and the server applies it only once. `today` is
 * the date on that phone when it is sent. `first`: a phone's plan from before it
 * was shared, which counts only while the household has nothing yet. `reset` is the
 * last reset that phone knew of, "" for none: changes made before a reset don't
 * count after it. Absent from an older app, whose changes always do.
 */
export type Batch = {
	id: string;
	today: IsoDate;
	edits: Edit[];
	first?: true;
	reset?: string;
};
/** A batch on the phone, waiting for the server to say it has it. */
export type WaitingBatch = Omit<Batch, "today" | "reset">;

/** The most edits in a batch. */
const MAX_EDITS = 1000;

export const waitingSchema = z.object({
	id: z.string().regex(/^[\w-]{1,64}$/),
	edits: z.array(editSchema).min(1).max(MAX_EDITS),
	first: z.literal(true).exactOptional(),
}) satisfies z.ZodType<WaitingBatch>;

export const batchSchema = waitingSchema.extend({
	today: z.string().refine(isIsoDate),
	reset: z.string().exactOptional(),
}) satisfies z.ZodType<Batch>;

/** What the server sends. */
export type ServerMessage =
	/**
	 * Everything, on connecting and after each change. `rev` goes up with every
	 * change and is 0 while nobody has sent any. `done` is the batch this answers.
	 * `purchases` are today's; a server from before phase 2b sends none. `recipes` are
	 * the household's own, only when they changed or the phone has others: they come
	 * with the plan, so that a phone always knows what the plan names. `reset` names the
	 * last time everything was erased; absent when it never was, and from an older server.
	 */
	| {
			type: "state";
			rev: number;
			plan: Plan;
			ticks: Ticks;
			purchases?: readonly Purchase[];
			/** Absent when nothing is being cooked, and from an older server. */
			cooking?: Cooking;
			/** Absent when nobody likes any recipe, and from an older server. */
			hearts?: Hearts;
			/** When each recipe was last cooked, of what is no longer in the plan. Absent when nothing was, and from an older server. */
			cooked?: CookedOn;
			/** On connecting: which household this is, the id of whose phone this is, and what everyone in it is called. */
			household?: { id: string; name: string };
			you?: string;
			people?: Names;
			recipes?: Own;
			reset?: string;
			done?: string;
	  }
	/** The batch can't be applied, now or later: don't send it again. */
	| { type: "refused"; id: string };

/**
 * What the app can erase, for everyone: everything but the history, or only the
 * history (the meals cooked and the things bought).
 */
export const eraseSchema = z.strictObject({ erase: z.enum(["everything", "history"]) });
export type Erase = z.infer<typeof eraseSchema>["erase"];

/** In the address a phone connects to: the `rev` of the own recipes it has. */
export const RECIPES = "recipes";

/** The earliest day the shared plan still has. */
const oldest = (today: IsoDate) => addDays(today, -KEEP_PAST_DAYS);

/**
 * Without long past days and past purchases, and without the ticks of what nothing
 * from today on needs. The last two weeks stay, for changes that arrive late. An
 * amount set by hand gets how many it is for, if an older app didn't say. Cooking that was
 * forgotten ends.
 */
export function settle(shared: Shared, today: IsoDate, data: Data): Shared {
	const plan = withAllServings(dropBefore(shared.plan, oldest(today)), data);
	const ticks = pruneTicks(shared.ticks, everything(plan, today, data));
	const purchases = keepPurchases(shared.purchases, ({ date }) => date >= today);
	const { cooking, hearts } = shared;
	return same(shared, {
		plan,
		ticks,
		purchases,
		...(cooking && !isOver(cooking, today) ? { cooking } : {}),
		...(hearts ? { hearts } : {}),
	});
}

const everything = (plan: Plan, today: IsoDate, data: Data) =>
	allLines(aggregate(plan, today, rangeEnd("all", plan, today), data));

/**
 * Before phase 2b an extra stayed on the list when it was ticked. Those ticked
 * then leave it now, as they would today, instead of coming back to buy.
 */
export function withoutTickedExtras(shared: Shared, today: IsoDate, data: Data): Shared {
	const bought = new Set(
		everything(shared.plan, today, data)
			.filter((line) => line.pending && covers(shared.ticks, line))
			.map((line) => line.key),
	);
	const extras = shared.plan.extras.filter(
		({ item }) => !bought.has(lineKey(item, data.dictionary)),
	);
	return settle({ ...shared, plan: { ...shared.plan, extras } }, today, data);
}

/** A purchase can't be from the future, nor cooking, whatever that phone's clock says. */
export function notLater(edits: readonly Edit[], today: IsoDate): Edit[] {
	return edits.map((edit) => {
		if (edit.do === "buy" && edit.purchase.date > today)
			return { ...edit, purchase: { ...edit.purchase, date: today } };
		if (edit.do === "cook" && edit.cooking.date > today)
			return { ...edit, cooking: { ...edit.cooking, date: today } };
		return edit;
	});
}

/** Without the hearts of anyone but who sent them: a phone may have been someone else's before. */
export function signedBy(edits: readonly Edit[], person: string): Edit[] {
	return edits.filter((edit) => edit.do !== "heart" || edit.person === person);
}

/**
 * The state after a batch. Settled first as well: what was bought for a meal
 * that is over must not count for one that is only being added now.
 */
export function applyBatch(
	shared: Shared,
	batch: WaitingBatch,
	today: IsoDate,
	data: Data,
): Shared {
	return settle(batch.edits.reduce(applyEdit, settle(shared, today, data)), today, data);
}

/**
 * The meals that `applyBatch` drops because their day is too long ago, for the
 * history: those the plan had, and those a phone sends only now.
 */
export function passed(
	shared: Shared,
	batch: WaitingBatch,
	today: IsoDate,
	data: Data,
): CookedMeal[] {
	const late = batch.edits.reduce(applyEdit, settle(shared, today, data));
	return [shared.plan, late.plan].flatMap((plan) => cookedBefore(plan, oldest(today), data));
}

/**
 * The day to go by: the phone's, unless its clock is wrong. Somewhere on earth
 * it is at most a day earlier or later than the server's UTC date.
 */
export function phoneDay(claimed: IsoDate, utc: IsoDate): IsoDate {
	return Math.abs(daysUntil(utc, claimed)) <= 1 ? claimed : utc;
}

/**
 * The edits that make this state out of nothing, to give the household the plan
 * a phone had before it was shared. One the server would refuse is left out, so
 * it can't take the rest down with it.
 */
export function rebuild({ plan, ticks }: Shared): Edit[] {
	const edits: Edit[] = [];
	for (const date of plannedDates(plan)) {
		for (const meal of day(plan, date)) {
			const { id } = meal;
			if (isItem(meal)) {
				edits.push({ do: "addItem", id, date, item: meal.item, buy: meal.buy ?? false });
				continue;
			}
			const { recipe, servings, changes = [] } = meal;
			const add = { do: "addMeal", id, date, recipe } as const;
			edits.push(servings === undefined ? add : { ...add, servings });
			for (const change of changes) edits.push({ do: "changeMeal", id, change });
		}
	}
	for (const { id, item } of plan.extras) edits.push({ do: "addExtra", id, item });
	for (const [key, quantities] of Object.entries(ticks))
		edits.push({ do: "tick", key, quantities });
	return edits.filter((edit) => editSchema.safeParse(edit).success).slice(0, MAX_EDITS);
}
