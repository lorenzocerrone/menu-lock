/**
 * What each planned meal still needs from the shop (docs/ROADMAP.md, step C).
 * The grocery list adds meals up, so its line for an ingredient is open again as
 * soon as a later meal needs more. For one meal the question is another: is there
 * enough for everything planned up to and including its day?
 */
import type { Data } from "./data";
import type { IsoDate } from "./dates";
import { aggregate, allLines, type GroceryLine } from "./grocery";
import { type EntryId, type Plan, plannedDates } from "./plan";
import { covers, type Ticks } from "./ticks";

/** One thing a meal needs. */
export type Need = {
	/** What this meal alone asks for, as a line of the grocery list. */
	own: GroceryLine;
	/** What everything planned up to its day asks for: what a tick has to cover. */
	upTo: GroceryLine;
	bought: boolean;
};

/**
 * The needs of every meal from `today` on, by its id, in the order of the shop.
 * An extra on a day is one need; one that is on the plan only has none. Extras on
 * no day are left out: they are for no meal.
 */
export function mealNeeds(
	plan: Plan,
	ticks: Ticks,
	today: IsoDate,
	data: Data,
): ReadonlyMap<EntryId, readonly Need[]> {
	const days: Plan = { ...plan, extras: [] };
	const needs = new Map<EntryId, Need[]>();
	for (const date of plannedDates(plan)) {
		if (date < today) continue;
		const upTo = new Map(
			allLines(aggregate(days, today, date, data)).map((line) => [line.key, line]),
		);
		for (const meal of plan.dates[date] ?? []) {
			const alone = aggregate({ dates: { [date]: [meal] }, extras: [] }, date, date, data);
			needs.set(
				meal.id,
				allLines(alone).flatMap((own) => {
					const all = upTo.get(own.key);
					return all ? [{ own, upTo: all, bought: covers(ticks, all) }] : [];
				}),
			);
		}
	}
	return needs;
}

/** How many of them are still to buy. */
export function toBuy(needs: readonly Need[]): number {
	return needs.filter((need) => !need.bought).length;
}
