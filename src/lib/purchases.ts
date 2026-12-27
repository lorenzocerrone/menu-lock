/**
 * Clearing a line of the grocery list, because it was bought or because it is
 * at home already, and the record a purchase leaves (docs/ROADMAP.md, phase 2b).
 * What the plan's days need is ticked and stays, struck through; an extra on no
 * day leaves the plan. Purchases are their own records, so they outlive both.
 */
import type { Data } from "./data";
import type { IsoDate } from "./dates";
import type { Edit, Shared } from "./edits";
import { aggregate, allLines, type GroceryLine, lineKey } from "./grocery";
import type { EntryId, Plan } from "./plan";
import type { ShoppingUnit } from "./schema";
import { isTicked, type Quantities, quantitiesOf } from "./ticks";

/** Something bought, once. */
export type Purchase = {
	id: string;
	/** The day it was marked bought, on that phone. */
	date: IsoDate;
	/** The grocery line's key and name at the time. */
	key: string;
	name: string;
	/** What `quantities.total` is in; `null` for something typed. */
	unit: ShoppingUnit | null;
	/** How much (ticks.ts). Empty when the line named no amount. */
	quantities: Quantities;
	/** Some of it was for a day of the plan, so its line stays, struck through. */
	planned?: true;
	/** Some of it was an extra. */
	extra?: true;
};

export const NO_PURCHASES: readonly Purchase[] = [];

export function addPurchase(all: readonly Purchase[], purchase: Purchase): readonly Purchase[] {
	return all.some(({ id }) => id === purchase.id) ? all : [...all, purchase];
}

/** The purchases that pass; the same list when all do. */
export function keepPurchases(
	all: readonly Purchase[],
	wanted: (purchase: Purchase) => boolean,
): readonly Purchase[] {
	const kept = all.filter(wanted);
	return kept.length === all.length ? all : kept;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** What was bought now: the extras, and what the days need beyond what was ticked before. */
function boughtNow(extras: Quantities, days: Quantities, before: Quantities = {}): Quantities {
	const sum: Quantities = { ...extras };
	for (const [unit, n] of Object.entries(days)) {
		const more = round3(n - (before[unit] ?? 0));
		if (more > 0) sum[unit] = round3((sum[unit] ?? 0) + more);
	}
	return sum;
}

/** The extras on no day that make up a line. */
function extrasOf(plan: Plan, key: string, data: Data) {
	return plan.extras.filter(({ item }) => lineKey(item, data.dictionary) === key);
}

/**
 * The edits that clear a line shown for the days `from` to `to`, and those that
 * undo it. With `purchase` it was bought; without, it was at home already.
 */
export function clearLine(
	{ plan, ticks }: Pick<Shared, "plan" | "ticks">,
	line: GroceryLine,
	from: IsoDate,
	to: IsoDate,
	data: Data,
	purchase: { id: string; date: IsoDate } | null,
): { edits: Edit[]; undo: Edit[]; removed: EntryId[] } {
	const { key } = line;
	const edits: Edit[] = [];
	const undo: Edit[] = [];
	const find = (part: Plan) => allLines(aggregate(part, from, to, data)).find((l) => l.key === key);

	const extras = extrasOf(plan, key, data);
	const removed = extras.map(({ id }) => id);
	if (extras.length > 0) {
		edits.push({ do: "remove", ids: removed });
		for (const { id, item } of extras) undo.push({ do: "addExtra", id, item });
	}

	const days = find({ ...plan, extras: [] });
	const before = ticks[key];
	const planned = days !== undefined && !isTicked(ticks, days);
	if (planned) {
		edits.push({ do: "tick", key, quantities: quantitiesOf(days) });
		undo.push({ do: "untick", key });
		if (before) undo.push({ do: "tick", key, quantities: before });
	}

	if (purchase && edits.length > 0) {
		const loose = find({ dates: {}, extras });
		const quantities = boughtNow(
			loose ? quantitiesOf(loose) : {},
			planned ? quantitiesOf(days) : {},
			before,
		);
		const { name, unit, extra } = line;
		edits.push({
			do: "buy",
			purchase: {
				...purchase,
				key,
				name,
				unit,
				quantities,
				...(planned ? { planned } : {}),
				...(extra ? { extra } : {}),
			},
		});
		undo.push({ do: "unbuy", ids: [purchase.id] });
	}
	return { edits, undo, removed };
}

/**
 * The edits that bring a struck-through line back. Bought today, it was a
 * mistake, so the purchase goes too; bought before, it was used up, and stays.
 */
export function bringBack(purchases: readonly Purchase[], key: string, today: IsoDate): Edit[] {
	const ids = purchases
		.filter((p) => p.key === key && p.planned && p.date === today)
		.map(({ id }) => id);
	const untick: Edit = { do: "untick", key };
	return ids.length > 0 ? [untick, { do: "unbuy", ids }] : [untick];
}
