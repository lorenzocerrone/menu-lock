/**
 * Everything a person can change that the household shares, as small messages:
 * what the shared list will send between phones (docs/ROADMAP.md, phase 2a).
 *
 * Each names what it changes by id and says what it becomes, never "the next
 * one" or "the other way round". So it means the same after someone else's
 * edits, and applying it twice in a row is the same as once. They are plain
 * JSON, and need neither the recipes nor today's date to be applied.
 */
import { z } from "zod";
import { withChange, withoutChange } from "./changes";
import { type Cooking, type Timer, withMarked, withoutTimer, withStep, withTimer } from "./cooking";
import { type IsoDate, isIsoDate } from "./dates";
import { type Hearts, NO_HEARTS, withHeart } from "./hearts";
import {
	addExtra,
	addItem,
	addMeal,
	type EntryId,
	type Extra,
	type ExtraEntry,
	findMeal,
	type ItemMeal,
	isItem,
	type MealChange,
	moveMeal,
	type Plan,
	type RecipeMeal,
	removeExtra,
	removeMeal,
	setChanges,
	setItem,
	setServings,
} from "./plan";
import { MAX_SERVINGS } from "./planCodec";
import { addPurchase, keepPurchases, type Purchase } from "./purchases";
import { SHOPPING_UNITS } from "./schema";
import { type Quantities, type Ticks, tick, untick } from "./ticks";

/** What the household shares. The day range is each phone's own. */
export type Shared = {
	plan: Plan;
	ticks: Ticks;
	/** Today's only, so that they can be taken back. The server keeps them all. */
	purchases: readonly Purchase[];
	/** What is being cooked. Absent: nothing. */
	cooking?: Cooking;
	/** Who likes which recipe. Absent: nobody likes any. */
	hearts?: Hearts;
};

export type Edit =
	/** `servings` absent: the recipe's own. */
	| { do: "addMeal"; id: EntryId; date: IsoDate; recipe: string; servings?: number }
	/** An extra on a day; `buy` puts it on the grocery list. */
	| { do: "addItem"; id: EntryId; date: IsoDate; item: Extra; buy: boolean }
	| { do: "addExtra"; id: EntryId; item: Extra }
	/** Meals and extras alike. */
	| { do: "remove"; ids: EntryId[] }
	/** To a day (its own one too): at a position among that day's others, or at the end. */
	| { do: "moveMeal"; id: EntryId; date: IsoDate; index?: number }
	/** `null`: the recipe's own. */
	| { do: "setServings"; id: EntryId; servings: number | null }
	| { do: "setItem"; id: EntryId; item?: Extra; buy?: boolean }
	/** Change one ingredient of a planned recipe (replaces any earlier change to it). */
	| { do: "changeMeal"; id: EntryId; change: MealChange }
	/** Put one ingredient back to the recipe's own. */
	| { do: "resetChange"; id: EntryId; key: string }
	/** Tick a grocery line, for the amounts it showed. */
	| { do: "tick"; key: string; quantities: Quantities }
	| { do: "untick"; key: string }
	/** Record a purchase. It ticks nothing by itself. */
	| { do: "buy"; purchase: Purchase }
	/** Forget purchases that were a mistake. */
	| { do: "unbuy"; ids: string[] }
	/** Cook this, in place of anything else that is being cooked. */
	| { do: "cook"; cooking: Cooking }
	/** Of what is being cooked, if it is still the one with this id: the step it is at, one that is done or isn't, a timer, the end. */
	| { do: "goToStep"; id: EntryId; step: number }
	| { do: "markStep"; id: EntryId; step: number; done: boolean }
	| { do: "setTimer"; id: EntryId; timer: Timer }
	| { do: "clearTimer"; id: EntryId; name: string }
	| { do: "finishCooking"; id: EntryId }
	/** Someone's heart on a recipe. The server takes only the one of who is signed in (`signedBy`). */
	| { do: "heart"; recipe: string; person: string; on: boolean };

/*
 * Edits as they arrive from a phone. Only their shape is checked: a recipe or an
 * ingredient this build doesn't know is kept, as it is in a link.
 *
 * What the server has stored is read with these too (readShared.ts), so never make one
 * stricter: what is there already would be left out.
 */
const id = z.string().regex(/^[\w-]{1,64}$/);
const date = z.string().refine(isIsoDate);
const text = z.string().max(500);
/** A name to look things up by, that isn't one every object has ("constructor"). */
const key = text.min(1).refine((k) => !(k in {}));
const amount = z.number().positive().exactOptional();
const unit = text.exactOptional();
const quantity = text.nullable();
/** How many an amount is for. As a recipe file has it: no upper limit. */
const amountServings = z.number().int().min(1).exactOptional();

const item = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("catalog"), key, amount, unit }),
	z.object({ kind: z.literal("custom"), name: text, quantity }),
]);
export const changeSchema = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("skip"), key }),
	z.object({
		kind: z.literal("swap"),
		key,
		for: key,
		amount,
		unit,
		servings: amountServings,
		toTaste: z.literal(true).exactOptional(),
	}),
	z.object({ kind: z.literal("set"), key, amount, unit, servings: amountServings }),
	z.object({ kind: z.literal("add"), key, amount, unit, servings: amountServings }),
	z.object({ kind: z.literal("swapFree"), key, name: text, quantity }),
	z.object({ kind: z.literal("addFree"), key, name: text, quantity }),
]);
export const changesSchema = z.array(changeSchema);
const quantities = z.record(key, z.number().nonnegative());
export const ticksSchema = z.record(key, quantities) satisfies z.ZodType<Ticks>;
const yes = z.literal(true).exactOptional();
const servings = z.number().int().min(1).max(MAX_SERVINGS);

export const purchaseSchema = z.object({
	id,
	date,
	key,
	name: text,
	unit: z.enum(SHOPPING_UNITS).nullable(),
	quantities,
	planned: yes,
	extra: yes,
}) satisfies z.ZodType<Purchase>;

/** What is planned, as it is stored: on a day, and on none. */
export const recipeMealSchema = z.object({
	id,
	recipe: key,
	servings: servings.exactOptional(),
	changes: z.array(changeSchema).exactOptional(),
}) satisfies z.ZodType<RecipeMeal>;
export const itemMealSchema = z.object({ id, item, buy: yes }) satisfies z.ZodType<ItemMeal>;
export const extraSchema = z.object({ id, item }) satisfies z.ZodType<ExtraEntry>;

const step = z.number().int().nonnegative();
const timer = z.object({ name: text.min(1), ends: z.number().int().nonnegative() });
export const cookingSchema = z.object({
	id,
	date,
	recipe: key,
	meal: id.exactOptional(),
	servings,
	step,
	ahead: z.array(step).max(1000).exactOptional(),
	timers: z.array(timer).max(100),
}) satisfies z.ZodType<Cooking>;

export const heartsSchema = z.record(key, z.array(id)) satisfies z.ZodType<Hearts>;

export const editSchema = z.discriminatedUnion("do", [
	z.object({
		do: z.literal("addMeal"),
		id,
		date,
		recipe: key,
		servings: servings.exactOptional(),
	}),
	z.object({ do: z.literal("addItem"), id, date, item, buy: z.boolean() }),
	z.object({ do: z.literal("addExtra"), id, item }),
	z.object({ do: z.literal("remove"), ids: z.array(id) }),
	z.object({
		do: z.literal("moveMeal"),
		id,
		date,
		index: z.number().int().nonnegative().exactOptional(),
	}),
	z.object({ do: z.literal("setServings"), id, servings: servings.nullable() }),
	z.object({
		do: z.literal("setItem"),
		id,
		item: item.exactOptional(),
		buy: z.boolean().exactOptional(),
	}),
	z.object({ do: z.literal("changeMeal"), id, change: changeSchema }),
	z.object({ do: z.literal("resetChange"), id, key }),
	z.object({
		do: z.literal("tick"),
		key,
		quantities,
	}),
	z.object({ do: z.literal("untick"), key }),
	z.object({
		do: z.literal("buy"),
		purchase: purchaseSchema,
	}),
	z.object({ do: z.literal("unbuy"), ids: z.array(id) }),
	z.object({ do: z.literal("cook"), cooking: cookingSchema }),
	z.object({ do: z.literal("goToStep"), id, step }),
	z.object({ do: z.literal("markStep"), id, step: step.min(1).max(1000), done: z.boolean() }),
	z.object({ do: z.literal("setTimer"), id, timer }),
	z.object({ do: z.literal("clearTimer"), id, name: text }),
	z.object({ do: z.literal("finishCooking"), id }),
	z.object({ do: z.literal("heart"), recipe: key, person: id, on: z.boolean() }),
]) satisfies z.ZodType<Edit>;

/** The state after an edit; the same one when it changes nothing. */
export function applyEdit(shared: Shared, edit: Edit): Shared {
	const plan = editPlan(shared.plan, edit);
	let { ticks, purchases } = shared;
	if (edit.do === "tick") ticks = tick(ticks, edit.key, edit.quantities);
	if (edit.do === "untick") ticks = untick(ticks, edit.key);
	if (edit.do === "buy") purchases = addPurchase(purchases, edit.purchase);
	if (edit.do === "unbuy") purchases = keepPurchases(purchases, (p) => !edit.ids.includes(p.id));
	const cooking = editCooking(shared.cooking, edit);
	let { hearts } = shared;
	if (edit.do === "heart")
		hearts = withHeart(hearts ?? NO_HEARTS, edit.recipe, edit.person, edit.on);
	return same(shared, {
		plan,
		ticks,
		purchases,
		...(cooking ? { cooking } : {}),
		...(hearts ? { hearts } : {}),
	});
}

function editCooking(cooking: Cooking | undefined, edit: Edit): Cooking | undefined {
	if (edit.do === "cook") return edit.cooking;
	if (!cooking || !("id" in edit) || edit.id !== cooking.id) return cooking;
	switch (edit.do) {
		case "goToStep":
			return withStep(cooking, edit.step);
		case "markStep":
			return withMarked(cooking, edit.step, edit.done);
		case "setTimer":
			return withTimer(cooking, edit.timer);
		case "clearTimer":
			return withoutTimer(cooking, edit.name);
		case "finishCooking":
			return undefined;
		default:
			return cooking;
	}
}

/** `next`, or `shared` itself when nothing in it changed. */
export function same(shared: Shared, next: Shared): Shared {
	return next.plan === shared.plan &&
		next.ticks === shared.ticks &&
		next.purchases === shared.purchases &&
		next.cooking === shared.cooking &&
		(next.hearts ?? NO_HEARTS) === (shared.hearts ?? NO_HEARTS)
		? shared
		: next;
}

function editPlan(plan: Plan, edit: Edit): Plan {
	switch (edit.do) {
		case "addMeal":
			return has(plan, edit.id)
				? plan
				: addMeal(plan, edit.date, edit.id, edit.recipe, edit.servings);
		case "addItem":
			return has(plan, edit.id) ? plan : addItem(plan, edit.date, edit.id, edit.item, edit.buy);
		case "addExtra":
			return has(plan, edit.id) ? plan : addExtra(plan, edit.id, edit.item);
		case "remove":
			return edit.ids.reduce((p, id) => removeExtra(removeMeal(p, id), id), plan);
		case "moveMeal":
			return moveMeal(plan, edit.id, edit.date, edit.index);
		case "setServings":
			return setServings(plan, edit.id, edit.servings ?? undefined);
		case "setItem":
			return setItem(plan, edit.id, edit);
		case "changeMeal":
			return editChanges(plan, edit.id, (changes) => withChange(changes, edit.change));
		case "resetChange":
			return editChanges(plan, edit.id, (changes) => withoutChange(changes, edit.key));
		case "tick":
		case "untick":
		case "buy":
		case "unbuy":
		case "cook":
		case "goToStep":
		case "markStep":
		case "setTimer":
		case "clearTimer":
		case "finishCooking":
		case "heart":
			return plan;
	}
}

const has = (plan: Plan, id: EntryId) =>
	findMeal(plan, id) !== null || plan.extras.some((extra) => extra.id === id);

function editChanges(
	plan: Plan,
	id: EntryId,
	edit: (changes: MealChange[] | undefined) => MealChange[],
): Plan {
	const meal = findMeal(plan, id)?.meal;
	return !meal || isItem(meal) ? plan : setChanges(plan, id, edit(meal.changes));
}
