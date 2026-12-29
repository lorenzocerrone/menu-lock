/**
 * Reading what the server has stored (docs/ROADMAP.md, step S). All of it came in through
 * the checks of edits.ts, so this should never find anything. If it does, only the part that
 * can't be read is left out and named; the rest stays exactly as it was stored.
 */
import type { z } from "zod";
import type { Data } from "./data";
import { type IsoDate, isIsoDate } from "./dates";
import {
	changeSchema,
	extraSchema,
	itemMealSchema,
	purchaseSchema,
	recipeMealSchema,
	type Shared,
	ticksSchema,
} from "./edits";
import { formatDate } from "./format";
import { type ExtraEntry, isEmpty, type MealEntry, type Plan, type RecipeMeal } from "./plan";
import type { Purchase } from "./purchases";
import type { Quantities, Ticks } from "./ticks";

export type ReadShared = {
	shared: Shared;
	/** What was left out, in words: "Tiramisu on Thu 31 Dec". */
	missing: string[];
};

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields =>
	typeof value === "object" && value !== null && !Array.isArray(value);
const fits = (schema: z.ZodType, value: unknown) => schema.safeParse(value).success;

/**
 * The stored state, or `null` when it can't be read as a whole: it is no plan at all, or there
 * was something on the plan and nothing of it can be read. That is not an empty household:
 * most likely a check of ours is too strict, and nothing may be built on it.
 */
export function readShared(json: string, data: Data): ReadShared | null {
	const raw = parse(json);
	if (!isObject(raw) || !isObject(raw.plan) || !isObject(raw.plan.dates)) return null;
	const missing: string[] = [];
	/** The entries that can be read. `whole`: what is missing when it isn't even a list. */
	const read = <T>(
		value: unknown,
		schema: z.ZodType<T>,
		whole: string,
		name: (entry: unknown) => string,
	): T[] => {
		if (!Array.isArray(value)) {
			missing.push(whole);
			return [];
		}
		return value.filter((entry) => {
			const good = fits(schema, entry);
			if (!good) missing.push(name(entry));
			return good;
		});
	};

	const dates: Plan["dates"] = {};
	for (const [date, meals] of Object.entries(raw.plan.dates)) {
		if (!isIsoDate(date) || !Array.isArray(meals)) {
			missing.push(isIsoDate(date) ? `everything on ${formatDate(date)}` : "a day of the plan");
			continue;
		}
		const kept = meals.flatMap((meal) => readMeal(meal, date, data, missing) ?? []);
		if (kept.length > 0) dates[date] = kept;
	}
	const extras = read<ExtraEntry>(
		raw.plan.extras,
		extraSchema,
		"the grocery items for no day",
		(entry) => `${itemName(entry, data)} on the grocery list`,
	);
	const plan = { dates, extras };
	if (missing.length > 0 && isEmpty(plan)) return null;

	const ticks: Ticks = {};
	if (isObject(raw.ticks)) {
		for (const [key, quantities] of Object.entries(raw.ticks)) {
			if (fits(ticksSchema, { [key]: quantities })) ticks[key] = quantities as Quantities;
			else missing.push(`that ${ingredientName(key, data)} was ticked off`);
		}
	} else missing.push("what was ticked off");

	// None in what was stored before phase 2b.
	const purchases = read<Purchase>(
		raw.purchases ?? [],
		purchaseSchema,
		"what was bought today",
		(entry) => `that ${ingredientName(isObject(entry) ? entry.key : null, data)} was bought`,
	);
	return { shared: { plan, ticks, purchases }, missing };
}

/** A meal or an extra on a day. Of a planned recipe as much is kept as can be. */
function readMeal(raw: unknown, date: IsoDate, data: Data, missing: string[]): MealEntry | null {
	const on = `on ${formatDate(date)}`;
	if (fits(itemMealSchema, raw) || fits(recipeMealSchema, raw)) return raw as MealEntry;
	if (!isObject(raw)) {
		missing.push(`something ${on}`);
		return null;
	}
	if ("item" in raw) {
		missing.push(`${itemName(raw, data)} ${on}`);
		return null;
	}
	const { servings, changes, ...meal } = raw;
	const title = data.recipeById.get(String(raw.recipe))?.title ?? "a meal";
	if (!fits(recipeMealSchema, meal)) {
		missing.push(`${title} ${on}`);
		return null;
	}
	const kept = meal as RecipeMeal;
	if (servings !== undefined) {
		if (fits(recipeMealSchema, { ...meal, servings })) kept.servings = servings as number;
		else missing.push(`the servings of ${title} ${on}`);
	}
	if (changes !== undefined) {
		const all: unknown[] = Array.isArray(changes) ? changes : [changes];
		const good = all.filter((change) => fits(changeSchema, change)) as RecipeMeal["changes"] & {};
		if (good.length > 0) kept.changes = good;
		if (good.length < all.length) missing.push(`changes to the ingredients of ${title} ${on}`);
	}
	return kept;
}

/** The rows of a table that can be read, as they are stored, and how many can't. */
export function readRows<T>(
	rows: readonly { json: string }[],
	schema: z.ZodType,
): { read: T[]; unreadable: number } {
	const read = rows.map(({ json }) => parse(json)).filter((row) => fits(schema, row)) as T[];
	return { read, unreadable: rows.length - read.length };
}

/** What an ingredient or something typed is called, as far as it can be told. */
function ingredientName(key: unknown, data: Data): string {
	if (typeof key !== "string" || key === "") return "something";
	return data.dictionary.entries.get(key)?.name ?? key.replace(/^custom:/, "").slice(0, 60);
}

/** The same for what an entry with an `item` is about. */
function itemName(entry: unknown, data: Data): string {
	const item = isObject(entry) && isObject(entry.item) ? entry.item : {};
	return ingredientName(item.key ?? item.name, data);
}

function parse(json: string): unknown {
	try {
		return JSON.parse(json);
	} catch {
		return undefined;
	}
}
