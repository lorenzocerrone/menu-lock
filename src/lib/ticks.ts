/**
 * What has been ticked off the grocery list. A tick remembers how much was
 * bought, and a line is ticked while that covers what it shows. So one tick
 * serves phones that look at different days, and the ticks of two phones merge
 * without losing any.
 */
import type { GroceryLine } from "./grocery";

/**
 * How much of one thing, by unit: `total` in its shopping unit, `+ball` for an
 * amount listed beside the total, `"1 pack"` for how many times a quantity was
 * typed. Empty when it is only wanted "to taste".
 */
export type Quantities = Record<string, number>;

/** What was bought, per grocery line (its key). */
export type Ticks = Record<string, Quantities>;

export const NO_TICKS: Ticks = {};

/** Amounts are compared at 3 decimals, so float noise never unticks a line. */
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Everything a line asks for, as a tick records it. */
export function quantitiesOf(line: GroceryLine): Quantities {
	const all: Quantities = {};
	if (line.amount !== null) all.total = round3(line.amount);
	for (const { unit, amount } of line.aside) all[`+${unit}`] = round3(amount);
	for (const text of line.customQuantities) all[`"${text}"`] = (all[`"${text}"`] ?? 0) + 1;
	return all;
}

/** Whether a line is done with: what was bought covers it, and no extra on it is still to buy. */
export function isTicked(ticks: Ticks, line: GroceryLine): boolean {
	return !line.pending && covers(ticks, line);
}

/** Whether what was bought is as much as the line asks for. */
export function covers(ticks: Ticks, line: GroceryLine): boolean {
	const bought = ticks[line.key];
	if (!bought) return false;
	return Object.entries(quantitiesOf(line)).every(([unit, n]) => n <= (bought[unit] ?? -1));
}

/**
 * Tick a line. Where it was ticked for more already the larger amount stays, so
 * the order in which two phones' ticks arrive doesn't matter.
 */
export function tick(ticks: Ticks, key: string, quantities: Quantities): Ticks {
	const had = ticks[key];
	const larger = Object.entries(quantities).filter(([unit, n]) => n > (had?.[unit] ?? -1));
	if (had && larger.length === 0) return ticks;
	return { ...ticks, [key]: { ...had, ...Object.fromEntries(larger) } };
}

/** Untick a line; the same ticks when it wasn't. */
export function untick(ticks: Ticks, key: string): Ticks {
	return keep(ticks, (k) => k !== key);
}

/**
 * Drop the ticks of what nothing needs any more. `lines` is everything planned
 * from today on, never one phone's range of days.
 */
export function pruneTicks(ticks: Ticks, lines: readonly GroceryLine[]): Ticks {
	const needed = new Set(lines.map((line) => line.key));
	return keep(ticks, (key) => needed.has(key));
}

function keep(ticks: Ticks, wanted: (key: string) => boolean): Ticks {
	const all = Object.entries(ticks);
	const kept = all.filter(([key]) => wanted(key));
	return kept.length === all.length ? ticks : Object.fromEntries(kept);
}
