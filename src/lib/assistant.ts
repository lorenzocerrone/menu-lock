/**
 * What an AI app is told about the plan and the recipes (docs/ROADMAP.md, step P):
 * plain text, as short as it can be, with the ids it needs to ask for more.
 * The tools themselves are in worker/mcp.ts.
 */
import { applyChanges } from "./changes";
import { type Data, ingredientsNamed, plainText, type Recipe } from "./data";
import { addDays, type IsoDate } from "./dates";
import { changesSchema, type Shared } from "./edits";
import { EMPTY_QUERY, filterRecipes } from "./filters";
import {
	formatChanges,
	formatCount,
	formatEquipment,
	formatExtra,
	formatFullDate,
	formatLastCooked,
	formatLineAmount,
	formatLineQuantity,
	formatMealDetails,
	formatNeeds,
	formatPlannedOn,
	formatRange,
	formatRecipeMeta,
	formatServes,
	formatShown,
	formatSources,
	formatStepDetails,
	formatStepNumber,
	formatSummary,
	formatTiming,
	formatUnknownRecipe,
} from "./format";
import {
	aggregate,
	allLines,
	arrange,
	type GroceryLine,
	type GroceryRange,
	progress,
	rangeEnd,
} from "./grocery";
import type { CookedMeal } from "./history";
import { mealNeeds, type Need, toBuy } from "./needs";
import {
	day,
	type ExtraEntry,
	entriesIn,
	isItem,
	type MealEntry,
	mealCount,
	type Plan,
	plannedDates,
	recipeDates,
} from "./plan";
import { covers, isTicked } from "./ticks";

/** An answer; `failed` when what was asked can't be done, and the text says why. */
export type Answer = { text: string; failed?: true };
const failed = (text: string): Answer => ({ text, failed: true });

/** The days always listed, planned or not. */
const WEEK = 7;

/**
 * Everything planned from today on, with what is left to buy, the free days of
 * the next week, and last the groceries that are for no day.
 */
export function describeWeek({ plan, ticks }: Shared, today: IsoDate, data: Data): Answer {
	const week = Array.from({ length: WEEK }, (_, i) => addDays(today, i));
	const later = plannedDates(plan).filter((date) => date >= addDays(today, WEEK));
	const needs = mealNeeds(plan, ticks, today, data);
	const days = [...week, ...later].map((date) => {
		const meals = day(plan, date).map(
			(meal) => `- ${describeMeal(meal, needs.get(meal.id) ?? [], data)}`,
		);
		return [formatFullDate(date), ...(meals.length > 0 ? meals : ["- nothing planned"])].join("\n");
	});
	const extras = describeExtras(plan.extras, today, data);
	return { text: [`Today is ${formatFullDate(today)}.`, ...days, ...extras].join("\n\n") };
}

/** The extras on no day, added up. All are still to buy: a bought one leaves the plan. */
function describeExtras(extras: ExtraEntry[], today: IsoDate, data: Data): string[] {
	const lines = allLines(aggregate({ dates: {}, extras }, today, today, data));
	if (lines.length === 0) return [];
	return [
		["Also to buy, for no day:", ...lines.map((line) => `- ${describeLine(line)}`)].join("\n"),
	];
}

/**
 * The grocery list as the app shows it, added up and by aisle: what is still to
 * buy, and last what is bought or at home already.
 */
export function describeGroceries(
	{ plan, ticks }: Shared,
	range: GroceryRange,
	today: IsoDate,
	data: Data,
): Answer {
	const to = rangeEnd(range, plan, today);
	const aisles = arrange(aggregate(plan, today, to, data), ticks);
	const { left, total } = progress(aisles, ticks);
	const meals = mealCount(entriesIn(plan, today, to));
	const loose = linesByKey({ dates: {}, extras: plan.extras }, today, to, data);
	const days = linesByKey({ ...plan, extras: [] }, today, to, data);

	const describe = (line: GroceryLine) => {
		const item = loose.get(line.key);
		const planned = days.get(line.key);
		// The line has all of it, also when what the days need was bought before.
		const only =
			item && planned && covers(ticks, planned)
				? `what the days need is bought, still to buy: ${describeLine(item)}`
				: "";
		const parts = [describeLine(line), line.sources.length > 0 ? formatSources(line) : "", only];
		return `- ${parts.filter(Boolean).join(" · ")}`;
	};
	const toBuy = aisles.flatMap(({ name, lines }) => {
		const open = lines.filter((line) => !isTicked(ticks, line));
		return open.length === 0 ? [] : [[name, ...open.map(describe)].join("\n")];
	});
	const done = allLines(aisles).filter((line) => isTicked(ticks, line));
	const text = [
		`Today is ${formatFullDate(today)}.\n${formatSummary(left, total, formatRange(today, to, today), meals)}`,
		...toBuy,
		...(done.length > 0 ? [`Bought or at home already: ${done.map(describeLine).join(", ")}`] : []),
	];
	return { text: text.join("\n\n") };
}

/** The grocery list's lines by their key. */
export const linesByKey = (plan: Plan, from: IsoDate, to: IsoDate, data: Data) =>
	new Map(allLines(aggregate(plan, from, to, data)).map((line) => [line.key, line]));

/** "Milk 1.5 l", or "Candles" when there is no quantity. */
export const describeLine = (line: GroceryLine) =>
	`${line.name} ${formatLineQuantity(line)}`.trim();

/** "Lasagna, serves 6 · 2 of 14 to buy: Egg 2, Salt to taste · id 3f9a". */
function describeMeal(meal: MealEntry, needs: readonly Need[], data: Data): string {
	const missing = needs
		.filter((need) => !need.bought)
		.map(({ own }) => describeLine(own))
		.join(", ");
	const left = needs.length === 0 ? "" : formatNeeds(toBuy(needs), needs.length);
	const parts = [nameMeal(meal, data), missing ? `${left}: ${missing}` : left, `id ${meal.id}`];
	return parts.filter(Boolean).join(" · ");
}

/** What a planned meal is: "Lasagna, serves 6, changed (without Onion)", "Leftover pizza, plan only". */
export function nameMeal(meal: MealEntry, data: Data): string {
	if (isItem(meal)) {
		const { name } = formatExtra(meal.item, data.dictionary);
		return [name, "extra", ...formatMealDetails(meal, data.dictionary)].join(", ");
	}
	const recipe = data.recipeById.get(meal.recipe);
	if (!recipe) return formatUnknownRecipe(meal.recipe);
	const servings = meal.servings ?? recipe.servings;
	const changes = formatChanges(
		applyChanges(recipe, meal.changes, data.dictionary),
		servings,
		recipe.servings,
	);
	const name = `${recipe.title}, ${formatServes(servings)}`;
	return changes ? `${name}, changed (${changes})` : name;
}

/** What to look for. All of it must fit; what is absent doesn't matter. */
export type RecipeSearch = {
	/** In the title or the description. */
	words?: string | undefined;
	ingredients?: string[] | undefined;
	max_minutes?: number | undefined;
	tags?: string[] | undefined;
	cuisine?: string | undefined;
	vegetarian?: boolean | undefined;
	/** Only the ones the household has hidden. */
	hidden?: boolean | undefined;
};

/** What is known about a recipe besides the recipe: when it was cooked, and when it will be. */
type Dates = { cooked: ReadonlyMap<string, IsoDate>; planned: Plan; today: IsoDate };

/** The recipes that fit, one a line. */
export function searchRecipes(search: RecipeSearch, dates: Dates, data: Data): Answer {
	const words = plainText(search.words ?? "")
		.split(/\s+/)
		.filter(Boolean);
	const ingredients = (search.ingredients ?? []).map((name) => ({
		name,
		keys: ingredientsNamed(data.dictionary, name),
	}));
	const from = search.hidden
		? [...data.recipeById.values()].filter((recipe) => !data.recipes.includes(recipe))
		: data.recipes;
	const found = filterRecipes(from, {
		...EMPTY_QUERY,
		diet: search.vegetarian === undefined ? [] : [search.vegetarian ? "veg" : "meat"],
		cuisines: search.cuisine === undefined ? [] : [search.cuisine],
		tags: search.tags ?? [],
		maxMinutes: search.max_minutes ?? null,
	}).flatMap((recipe) => {
		const text = plainText(`${recipe.title} ${recipe.description ?? ""}`);
		if (!words.every((word) => text.includes(word))) return [];
		const has = ingredients.map(({ keys }) => recipe.lines.filter((line) => keys.has(line.key)));
		if (has.some((lines) => lines.length === 0)) return [];
		return [{ recipe, has: [...new Set(has.flat().map((line) => line.name))] }];
	});
	const unknown = ingredients
		.filter(({ keys }) => keys.size === 0)
		.map(({ name }) => `No ingredient is called "${name}".`);
	const lines = found.map(({ recipe, has }) => `- ${describeRecipe(recipe, has, dates)}`);
	const shown = `${formatShown(found.length, from.length)}${search.hidden ? " hidden" : ""} recipes${found.length > 0 ? ":" : "."}`;
	return { text: [...unknown, shown, ...lines].join("\n") };
}

function describeRecipe(recipe: Recipe, has: readonly string[], dates: Dates): string {
	return [
		recipe.title,
		...formatRecipeMeta(recipe),
		...(recipe.vegetarian ? ["vegetarian"] : []),
		recipe.tags.join(", "),
		has.length > 0 ? `has ${has.join(", ")}` : "",
		...datesOf(recipe, dates),
		`id ${recipe.id}`,
	]
		.filter(Boolean)
		.join(" · ");
}

function datesOf({ id }: Recipe, { cooked, planned, today }: Dates): string[] {
	const coming = (recipeDates(planned).get(id) ?? []).filter((date) => date >= today);
	return [
		formatLastCooked(cooked.get(id)),
		coming.length > 0 ? `planned ${formatPlannedOn(coming, today)}` : "not planned",
	];
}

/** Which part of the history: `from` and `to` are days, both included. */
export type HistoryWish = {
	from?: IsoDate | undefined;
	to?: IsoDate | undefined;
	recipe?: string | undefined;
};
/** How far back it goes when nothing is asked for in particular, and how many meals it lists. */
const HISTORY_DAYS = 14;
const MAX_LISTED = 100;

/** What was cooked, day by day, and how often. `meals` are all there are, oldest first. */
export function describeCooked(
	{ from, to, recipe: name }: HistoryWish,
	meals: readonly CookedMeal[],
	today: IsoDate,
	data: Data,
): Answer {
	const now = `Today is ${formatFullDate(today)}.`;
	const [first] = meals;
	if (!first) return { text: `${now} No meal is recorded yet.` };
	const start = `The records start on ${formatFullDate(first.date)}.`;
	const since =
		from ?? (to === undefined && name === undefined ? addDays(today, -HISTORY_DAYS) : first.date);
	const until = to ?? addDays(today, -1);
	// By title too: a recipe that is gone has no id to find it by.
	const id = name === undefined ? undefined : findRecipe(name, data)?.id;
	const isWanted = ({ recipe, title }: CookedMeal) =>
		name === undefined ||
		recipe === (id ?? name.trim()) ||
		plainText(title) === plainText(name.trim());
	const found = meals.filter((meal) => meal.date >= since && meal.date <= until && isWanted(meal));
	const period = `from ${formatFullDate(since)} to ${formatFullDate(until)}`;
	if (found.length === 0) return { text: `${now} Nothing recorded ${period}. ${start}` };

	const listed = found.slice(-MAX_LISTED);
	const days = [...new Set(listed.map(({ date }) => date))].map((date) =>
		[
			formatFullDate(date),
			...listed.filter((meal) => meal.date === date).map((meal) => `- ${nameCooked(meal, data)}`),
		].join("\n"),
	);
	const times = new Map<string, { title: string; n: number }>();
	for (const { recipe, title } of found)
		times.set(recipe, { title, n: (times.get(recipe)?.n ?? 0) + 1 });
	const often = [...times.values()]
		.sort((a, b) => b.n - a.n)
		.map(({ title, n }) => `${title} ${n}`)
		.join(", ");
	const left = found.length - listed.length;
	return {
		text: [
			`${now} ${formatCount(found.length, "meal")} cooked ${period}. ${start}`,
			...(left > 0 ? [`Only the last ${MAX_LISTED} are listed, but all are counted.`] : []),
			...days,
			`How often: ${often}`,
		].join("\n\n"),
	};
}

/** A meal of the past. One whose recipe is gone has the title it had. */
function nameCooked({ id, recipe, title, servings, changes = [] }: CookedMeal, data: Data): string {
	const read = changesSchema.safeParse(changes); // a record's changes are stored as they came
	const about =
		data.recipeById.has(recipe) && read.success
			? nameMeal({ id, recipe, ...(servings ? { servings } : {}), changes: read.data }, data)
			: [title, servings ? formatServes(servings) : "", changes.length > 0 ? "changed" : ""]
					.filter(Boolean)
					.join(", ");
	return `${about} · recipe ${recipe}`;
}

/** A recipe by its id, or by its exact title; also a hidden one, when no other has that title. */
export function findRecipe(name: string, data: Data): Recipe | undefined {
	return (
		data.recipeById.get(name.trim()) ??
		[...data.recipes, ...data.recipeById.values()].find(
			(recipe) => plainText(recipe.title) === plainText(name.trim()),
		)
	);
}

/** Why a recipe isn't found, with those whose title shares a word with it. */
export function noSuchRecipe(name: string, data: Data): string {
	const wordsOf = (text: string) =>
		plainText(text)
			.split(/[^\p{L}]+/u)
			.filter((word) => word.length > 3);
	const wanted = wordsOf(name);
	const near = data.recipes
		.filter(({ id, title }) => wordsOf(`${id} ${title}`).some((word) => wanted.includes(word)))
		.slice(0, 5)
		.map(({ id }) => id);
	const hint =
		near.length > 0 ? `Close to it: ${near.join(", ")}.` : "search_recipes lists the ids.";
	return `No recipe has the id "${name}". ${hint}`;
}

/** One recipe, whole, with its amounts for `servings` (its own when absent). */
export function showRecipe(
	name: string,
	servings: number | undefined,
	dates: Dates,
	data: Data,
	/** Which version it is, in words. */
	version = "",
): Answer {
	const recipe = findRecipe(name, data);
	if (!recipe) return failed(noSuchRecipe(name, data));
	const wanted = servings ?? recipe.servings;
	const lines = recipe.lines.map((line) => {
		const amount = formatLineAmount(line, wanted, recipe.servings);
		const about = [line.note, line.optional ? "optional" : ""].filter(Boolean).join(", ");
		return `- ${line.name} ${amount}${about ? ` (${about})` : ""}`;
	});
	const equipment = formatEquipment(recipe.steps);
	const facts = [
		formatServes(wanted),
		formatTiming(recipe),
		recipe.cuisine,
		recipe.vegetarian ? "vegetarian" : "",
		recipe.tags.join(", "),
		...datesOf(recipe, dates),
		version,
		`id ${recipe.id}`,
	];
	const text = [
		[recipe.title, facts.filter(Boolean).join(" · "), recipe.description].filter(Boolean),
		[
			`Ingredients for ${wanted}${wanted === recipe.servings ? "" : ` (written for ${recipe.servings})`}:`,
			...lines,
		],
		...(equipment ? [[`Have ready: ${equipment}`]] : []),
		recipe.steps.map((step, i) => {
			const details = formatStepDetails(step);
			return `${formatStepNumber(i)}. ${step.text}${details ? ` (${details})` : ""}`;
		}),
	];
	return { text: text.map((part) => part.join("\n")).join("\n\n") };
}
