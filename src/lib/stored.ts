/**
 * What is kept in localStorage (REWRITE_PLAN §5.7), as pure encode/decode: the
 * household's plan and ticks as the server last sent them, this phone's changes
 * that the server doesn't have yet, and the days its grocery list covers. With
 * those the app starts, and works, without a connection.
 *
 *   { "version": 1, "plan": <planCodec.ts>,
 *     "grocery": { "ticks": { <line>: { <unit>: amount } }, "range": "all" | { "days": n } },
 *     "waiting": [{ "id", "edits": [<edits.ts>] }], "purchases": [<today's, purchases.ts>],
 *     "cooking": <cooking.ts>, absent when nothing is,
 *     "hearts": <hearts.ts>, absent when there are none,
 *     "cooked": the day each recipe was last cooked, as the server said (history.ts),
 *     "household": what the household is called, once the server has said,
 *     "you", "people": whose phone it is and what everyone is called, once the server has said,
 *     "reset": the last reset this phone knows of, absent when it knows of none,
 *     "dropped": how many changes one took, until someone has seen that; absent when none }
 */
import { z } from "zod";
import type { Cooking } from "./cooking";
import type { Dictionary } from "./data";
import { type IsoDate, isIsoDate } from "./dates";
import { cookingSchema, heartsSchema, purchaseSchema } from "./edits";
import { DEFAULT_GROCERY, type GroceryState } from "./grocery";
import type { Hearts, Names } from "./hearts";
import type { CookedOn } from "./history";
import { type WaitingBatch, waitingSchema } from "./household";
import { EMPTY_PLAN, type EntryId, type Plan } from "./plan";
import { fromWire, toWire } from "./planCodec";
import { NO_PURCHASES, type Purchase } from "./purchases";

/** Bump when the stored shape changes incompatibly; a build refuses payloads newer than it knows. */
export const STORED_VERSION = 1;

export type StoredState = {
	plan: Plan;
	grocery: GroceryState;
	waiting: WaitingBatch[];
	purchases: readonly Purchase[];
	cooking?: Cooking;
	hearts?: Hearts;
	cooked?: CookedOn;
	household?: string;
	you?: string;
	people?: Names;
	reset?: string;
	dropped?: number;
};

export const NOTHING_STORED: StoredState = {
	plan: EMPTY_PLAN,
	grocery: DEFAULT_GROCERY,
	waiting: [],
	purchases: NO_PURCHASES,
};

const storedGrocery = z.object({
	// What was bought, per line, by unit (ticks.ts).
	ticks: z.record(z.string(), z.record(z.string(), z.number())).catch({}),
	range: z.union([z.literal("all"), z.object({ days: z.number().int().min(1) })]).catch("all"),
});

const stored = z.object({
	version: z.number().int().min(0).catch(0),
	plan: z.unknown().optional(),
	grocery: storedGrocery.catch(DEFAULT_GROCERY),
	// Missing in what was stored before the plan was shared.
	waiting: z.array(z.unknown()).catch([]),
	// Missing in what was stored before phase 2b.
	purchases: z.array(purchaseSchema).catch([]),
	cooking: cookingSchema.optional().catch(undefined),
	hearts: heartsSchema.optional().catch(undefined),
	cooked: z.record(z.string(), z.string().refine(isIsoDate)).optional().catch(undefined),
	household: z.string().optional().catch(undefined),
	you: z.string().optional().catch(undefined),
	people: z.record(z.string(), z.string()).optional().catch(undefined),
	reset: z.string().optional().catch(undefined),
	dropped: z.number().int().positive().optional().catch(undefined),
});

export function encodeStored(state: StoredState): string {
	return JSON.stringify({
		version: STORED_VERSION,
		plan: toWire(state.plan),
		grocery: state.grocery,
		waiting: state.waiting,
		purchases: state.purchases,
		cooking: state.cooking,
		hearts: state.hearts,
		cooked: state.cooked,
		household: state.household,
		you: state.you,
		people: state.people,
		reset: state.reset || undefined,
		dropped: state.dropped || undefined,
	});
}

function parseJson(raw: string): unknown {
	try {
		return JSON.parse(raw);
	} catch {
		return undefined;
	}
}

/**
 * Read a stored payload as of `today` (long past days drop off the plan). `null`
 * for garbage, or for a payload newer than this build understands. A plan that
 * can't be read comes back empty, a change that can't is dropped; the rest is kept.
 */
export function decodeStored(
	raw: string,
	today: IsoDate,
	dictionary: Dictionary,
	newId: () => EntryId,
): StoredState | null {
	const parsed = stored.safeParse(parseJson(raw));
	if (!parsed.success || parsed.data.version > STORED_VERSION) return null;
	return {
		plan: fromWire(parsed.data.plan ?? {}, today, dictionary, newId) ?? EMPTY_PLAN,
		grocery: parsed.data.grocery,
		waiting: parsed.data.waiting.flatMap((raw) => {
			const batch = waitingSchema.safeParse(raw);
			return batch.success ? [batch.data] : [];
		}),
		purchases: parsed.data.purchases,
		...(parsed.data.cooking ? { cooking: parsed.data.cooking } : {}),
		...(parsed.data.hearts ? { hearts: parsed.data.hearts } : {}),
		...(parsed.data.cooked ? { cooked: parsed.data.cooked } : {}),
		...(parsed.data.household ? { household: parsed.data.household } : {}),
		...(parsed.data.you ? { you: parsed.data.you } : {}),
		...(parsed.data.people ? { people: parsed.data.people } : {}),
		...(parsed.data.reset ? { reset: parsed.data.reset } : {}),
		...(parsed.data.dropped ? { dropped: parsed.data.dropped } : {}),
	};
}

/** Whether a phone has anything of a household in `raw`, or only what the app stores when it is first opened. */
export function hasSomething(raw: string | null): boolean {
	const kept = stored.safeParse(raw === null ? null : parseJson(raw));
	if (!kept.success) return false;
	const { you, waiting, plan } = kept.data;
	const { dates = {}, extras = [] } = (plan ?? {}) as { dates?: object; extras?: unknown[] };
	return you !== undefined || waiting.length + Object.keys(dates).length + extras.length > 0;
}
