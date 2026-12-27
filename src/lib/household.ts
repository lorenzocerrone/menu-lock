/**
 * The household's shared state and how it moves on: what the server does with
 * the changes a phone sends (docs/ROADMAP.md, phase 2a). Pure, so the phones
 * can work out the same thing while they wait or are offline.
 */
import { z } from "zod";
import type { Data } from "./data";
import { daysUntil, type IsoDate, isIsoDate } from "./dates";
import { applyEdit, type Edit, editSchema, type Shared } from "./edits";
import { aggregate, allLines, rangeEnd } from "./grocery";
import { dropBefore, type Plan } from "./plan";
import { pruneTicks, type Ticks } from "./ticks";

/**
 * Edits sent together. `id` is the batch's own: a phone that never heard back
 * sends the same batch again, and the server applies it only once. `today` is
 * the date on that phone.
 */
export type Batch = { id: string; today: IsoDate; edits: Edit[] };

export const batchSchema = z.object({
	id: z.string().regex(/^[\w-]{1,64}$/),
	today: z.string().refine(isIsoDate),
	edits: z.array(editSchema).min(1).max(1000),
}) satisfies z.ZodType<Batch>;

/** What the server sends. */
export type ServerMessage =
	/**
	 * Everything, on connecting and after each change. `rev` goes up with every
	 * change and is 0 while nobody has sent any. `done` is the batch this answers.
	 */
	| { type: "state"; rev: number; plan: Plan; ticks: Ticks; done?: string }
	/** The batch can't be applied, now or later: don't send it again. */
	| { type: "refused"; id: string };

/** Without past days, and without the ticks of what nothing needs any more. */
export function settle(shared: Shared, today: IsoDate, data: Data): Shared {
	const plan = dropBefore(shared.plan, today);
	const everything = aggregate(plan, today, rangeEnd("all", plan, today), data);
	const ticks = pruneTicks(shared.ticks, allLines(everything));
	return plan === shared.plan && ticks === shared.ticks ? shared : { plan, ticks };
}

/**
 * The state after a batch. Settled first as well: what was bought for a meal
 * that is over must not count for one that is only being added now.
 */
export function applyBatch(shared: Shared, batch: Batch, today: IsoDate, data: Data): Shared {
	return settle(batch.edits.reduce(applyEdit, settle(shared, today, data)), today, data);
}

/**
 * The day to go by: the phone's, unless its clock is wrong. Somewhere on earth
 * it is at most a day earlier or later than the server's UTC date.
 */
export function phoneDay(claimed: IsoDate, utc: IsoDate): IsoDate {
	return Math.abs(daysUntil(utc, claimed)) <= 1 ? claimed : utc;
}
