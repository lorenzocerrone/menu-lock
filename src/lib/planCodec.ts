/**
 * The plan as JSON, for keeping it on the phone (stored.ts):
 *
 *   {"dates":{"2026-11-16":[{"recipe":"lentil_dal","servings":4,"id":"…"}]},
 *    "extras":[{"name":"milk","amount":1,"unit":"l","id":"…"},{"name":"Toilet paper","quantity":"1 pack","id":"…"}]}
 *
 * A meal that is not a recipe but an ingredient is
 * `{"item":{"name":"Leftover pizza","quantity":null},"buy":true}`, and a planned
 * recipe's ingredient changes are `"changes":[{"swap":"scallion","for":"onion"}]`
 * (or, for something typed freely, `{"swap":"scallion","name":"Shallots","quantity":"2"}`).
 *
 * This is what plan links held (REWRITE_PLAN §5.4) until the plan moved to the
 * server; reading is as forgiving as it was for those.
 */
import { z } from "zod";
import { freeKey } from "./changes";
import { type Dictionary, lookup } from "./data";
import { addDays, type IsoDate, isIsoDate } from "./dates";
import {
	type EntryId,
	type Extra,
	type ExtraEntry,
	isEmpty,
	isItem,
	KEEP_PAST_DAYS,
	type MealChange,
	type MealEntry,
	type Plan,
	type RecipeMeal,
} from "./plan";
import { resolveUnit, toShopping } from "./units";

/** A change to one ingredient of a planned recipe: the first field says which kind. */
type WireChange =
	| { skip: string }
	| {
			swap: string;
			for: string;
			amount?: number;
			unit?: string;
			servings?: number;
			toTaste?: true;
	  }
	| { set: string; amount?: number; unit?: string; servings?: number }
	| { add: string; amount?: number; unit?: string; servings?: number }
	/** Freely typed, not in the dictionary: the name and the quantity as written. */
	| { swap: string; name: string; quantity: string | null }
	| { addName: string; quantity: string | null };
/**
 * A meal is `{recipe, servings?, changes?}`, or `{item, buy?}` for something that
 * is not a recipe. A bare recipe id is read too.
 */
type WireMeal =
	| { recipe: string; servings?: number; changes?: WireChange[]; id: EntryId }
	| { item: WireExtra; buy?: true; id: EntryId };
/** Untagged: a custom extra always carries `quantity`, a catalog extra never does. */
type WireExtra =
	| { name: string; amount?: number; unit?: string }
	| { name: string; quantity: string | null };
/** `dates` and `extras` are left out when empty. */
export type WirePlan = {
	dates?: Record<string, WireMeal[]>;
	extras?: (WireExtra & { id: EntryId })[];
};

const wireMeal = z.union([
	z.string(),
	z.looseObject({
		recipe: z.string(),
		// Read leniently: servings that make no sense fall back to the recipe's own.
		servings: z.unknown().optional(),
		changes: z.array(z.unknown()).nullish(),
	}),
	z.looseObject({ item: z.looseObject({}), buy: z.boolean().nullish() }),
]);

const wireChange = z.looseObject({
	skip: z.string().optional(),
	swap: z.string().optional(),
	set: z.string().optional(),
	add: z.string().optional(),
	for: z.string().optional(),
	name: z.string().optional(),
	addName: z.string().optional(),
	quantity: z.string().nullish().catch(undefined),
	amount: z.number().positive().nullish().catch(undefined),
	unit: z.string().nullish().catch(undefined),
	servings: z.number().int().min(1).nullish().catch(undefined),
	toTaste: z.literal(true).nullish().catch(undefined),
});

const wireExtra = z.looseObject({
	name: z.string(),
	quantity: z.string().nullish(),
	amount: z.number().nullish(),
	unit: z.string().nullish(),
});

/** Only the outline is checked here: each day, meal and extra is read on its own, so one bad one is dropped, not fatal. */
const wirePlan = z.looseObject({
	dates: z.record(z.string(), z.unknown()).optional(),
	extras: z.array(z.unknown()).optional(),
});

/** The most servings a meal can have: more is a typo (or a hand-edited link). */
export const MAX_SERVINGS = 99;

/**
 * How far ahead a plan may reach. The planner draws every day up to the last
 * planned one, so a date centuries away (a hand-edited copy) would hang it.
 */
export const PLAN_HORIZON_DAYS = 365;

/** Servings as read from storage: a whole number from 1 to MAX_SERVINGS, or none. */
function readServings(raw: unknown): number | undefined {
	if (typeof raw !== "number" || !Number.isFinite(raw)) return undefined;
	const n = Math.round(raw);
	return n < 1 ? undefined : Math.min(n, MAX_SERVINGS);
}

function writeChange(change: MealChange): WireChange {
	if (change.kind === "swapFree")
		return { swap: change.key, name: change.name, quantity: change.quantity };
	if (change.kind === "addFree") return { addName: change.name, quantity: change.quantity };
	const quantity: { amount?: number; unit?: string; servings?: number } = {};
	if (change.kind !== "skip") {
		if (change.amount !== undefined) quantity.amount = change.amount;
		if (change.unit !== undefined) quantity.unit = change.unit;
		if (change.servings !== undefined) quantity.servings = change.servings;
	}
	switch (change.kind) {
		case "skip":
			return { skip: change.key };
		case "swap":
			return {
				swap: change.key,
				for: change.for,
				...quantity,
				...(change.toTaste ? { toTaste: true } : {}),
			};
		case "set":
			return { set: change.key, ...quantity };
		case "add":
			return { add: change.key, ...quantity };
	}
}

function writeExtra(extra: Extra): WireExtra {
	if (extra.kind === "custom") return { name: extra.name, quantity: extra.quantity };
	const out: { name: string; amount?: number; unit?: string } = { name: extra.key };
	if (extra.amount !== undefined) out.amount = extra.amount;
	if (extra.unit !== undefined) out.unit = extra.unit;
	return out;
}

function writeMeal(meal: MealEntry): WireMeal {
	const { id } = meal;
	if (isItem(meal)) {
		const item = writeExtra(meal.item);
		return meal.buy ? { item, buy: true, id } : { item, id };
	}
	const { recipe, servings, changes } = meal;
	return {
		recipe,
		...(servings === undefined ? {} : { servings }),
		...(changes?.length ? { changes: changes.map(writeChange) } : {}),
		id,
	};
}

/** The plan as the JSON value that is stored. */
export function toWire(plan: Plan): WirePlan {
	const wire: WirePlan = {};
	const dates = Object.keys(plan.dates).sort();
	if (dates.length > 0) {
		wire.dates = {};
		for (const date of dates) wire.dates[date] = (plan.dates[date] ?? []).map(writeMeal);
	}
	if (plan.extras.length > 0)
		wire.extras = plan.extras.map(({ id, item }) => ({ ...writeExtra(item), id }));
	return wire;
}

/** A change as written on the wire, or `null` for one that can't be read: it is dropped, not fatal. */
function readChange(raw: unknown, dictionary: Dictionary): MealChange | null {
	const parsed = wireChange.safeParse(raw);
	if (!parsed.success) return null;
	const c = parsed.data;
	const quantity: { amount?: number; unit?: string; servings?: number } = {};
	if (c.amount != null) quantity.amount = c.amount;
	const unit = c.unit?.trim();
	if (unit) quantity.unit = unit;
	if (c.servings != null) quantity.servings = c.servings;
	const known = (key: string | undefined): key is string =>
		key !== undefined && dictionary.entries.has(key);
	const name = (c.addName ?? c.name)?.trim();
	const text = c.quantity?.trim() || null;
	if (c.skip) return { kind: "skip", key: c.skip };
	if (c.swap && c.for === undefined && name)
		return { kind: "swapFree", key: c.swap, name, quantity: text };
	if (c.addName !== undefined)
		return name ? { kind: "addFree", key: freeKey(name), name, quantity: text } : null;
	if (c.swap)
		return known(c.for)
			? {
					kind: "swap",
					key: c.swap,
					for: c.for,
					...quantity,
					...(c.toTaste ? { toTaste: true } : {}),
				}
			: null;
	if (c.set) return { kind: "set", key: c.set, ...quantity };
	if (known(c.add)) return { kind: "add", key: c.add, ...quantity };
	return null;
}

const ID = /^[\w-]{1,64}$/;

/** Gives each entry read its stored id, or a new one when it has none or one already used. */
function idReader(newId: () => EntryId): (raw: unknown) => EntryId {
	const used = new Set<EntryId>();
	return (raw) => {
		const stored = typeof raw === "object" && raw !== null && "id" in raw ? raw.id : undefined;
		const id =
			typeof stored === "string" && ID.test(stored) && !used.has(stored) ? stored : newId();
		used.add(id);
		return id;
	};
}

function readMeal(
	meal: z.infer<typeof wireMeal>,
	dictionary: Dictionary,
	idOf: (raw: unknown) => EntryId,
): MealEntry | null {
	if (typeof meal === "string") return { id: idOf(meal), recipe: meal };
	if ("item" in meal) {
		const parsed = wireExtra.safeParse(meal.item);
		const item = parsed.success ? readExtra(parsed.data, dictionary) : null;
		if (!item) return null;
		const id = idOf(meal);
		return meal.buy ? { id, item, buy: true } : { id, item };
	}
	if (!("recipe" in meal) || typeof meal.recipe !== "string") return null;
	const out: RecipeMeal = { id: idOf(meal), recipe: meal.recipe };
	const servings = readServings(meal.servings);
	if (servings !== undefined) out.servings = servings;
	// One change per ingredient: a later one for the same key replaces the earlier.
	const changes = new Map<string, MealChange>();
	for (const raw of Array.isArray(meal.changes) ? meal.changes : []) {
		const change = readChange(raw, dictionary);
		if (change) changes.set(change.key, change);
	}
	if (changes.size > 0) out.changes = [...changes.values()];
	return out;
}

function readExtra(raw: z.infer<typeof wireExtra>, dictionary: Dictionary): Extra | null {
	const name = raw.name.trim();
	if (name === "") return null;
	if ("quantity" in raw) return { kind: "custom", name, quantity: raw.quantity ?? null };

	const amount = raw.amount != null && raw.amount > 0 ? raw.amount : undefined;
	const unit = raw.unit?.trim() || undefined;
	const written = amount === undefined ? null : [String(amount), unit].filter(Boolean).join(" ");
	const known = lookup(dictionary, name);
	// Not in the dictionary: keep it as typed, on its own line.
	if (!known) return { kind: "custom", name, quantity: written };
	if (amount === undefined) return { kind: "catalog", key: known.key };
	const { ingredient } = known;
	const resolved = resolveUnit(unit, ingredient.count);
	const converts =
		resolved !== null && toShopping(amount, resolved, ingredient.unit, ingredient.count) !== null;
	// An amount the list can't add up is kept as text, never mis-measured.
	if (!converts) return { kind: "custom", name: ingredient.name, quantity: written };
	return unit === undefined
		? { kind: "catalog", key: known.key, amount }
		: { kind: "catalog", key: known.key, amount, unit };
}

/**
 * Read a stored plan as of `today`: days more than KEEP_PAST_DAYS ago or
 * PLAN_HORIZON_DAYS ahead and days without meals are dropped; a day, meal or
 * extra that can't be read is dropped and the rest kept; unknown recipe ids
 * are kept. `null` for anything that isn't a dated plan, and when nothing at
 * all could be read. `newId` names what has no stored id.
 */
export function fromWire(
	json: unknown,
	today: IsoDate,
	dictionary: Dictionary,
	newId: () => EntryId,
): Plan | null {
	let unreadable = 0;
	const parsed = wirePlan.safeParse(json);
	if (!parsed.success) return null;
	const wire = parsed.data;
	// The weekday shape from before plans were dated is no longer read.
	if ("days" in wire && wire.dates === undefined) return null;

	const idOf = idReader(newId);
	const horizon = addDays(today, PLAN_HORIZON_DAYS);
	const oldest = addDays(today, -KEEP_PAST_DAYS);
	const dates: Record<IsoDate, MealEntry[]> = {};
	for (const date of Object.keys(wire.dates ?? {}).sort()) {
		const raw = wire.dates?.[date];
		if (!isIsoDate(date) || !Array.isArray(raw)) {
			unreadable++;
			continue;
		}
		if (raw.length === 0 || date < oldest) continue;
		if (date > horizon) {
			unreadable++;
			continue;
		}
		const meals: MealEntry[] = [];
		for (const item of raw) {
			const meal = wireMeal.safeParse(item);
			const read = meal.success ? readMeal(meal.data, dictionary, idOf) : null;
			if (read) meals.push(read);
			else unreadable++;
		}
		if (meals.length > 0) dates[date] = meals;
	}
	const extras: ExtraEntry[] = [];
	for (const raw of wire.extras ?? []) {
		const parsedExtra = wireExtra.safeParse(raw);
		const extra = parsedExtra.success ? readExtra(parsedExtra.data, dictionary) : null;
		if (extra) extras.push({ id: idOf(raw), item: extra });
		else unreadable++;
	}
	const plan = { dates, extras };
	return unreadable > 0 && isEmpty(plan) ? null : plan;
}
