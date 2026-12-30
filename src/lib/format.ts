/**
 * Every user-facing number, date and quantity string. Pure: the UI calls into
 * here, so what something says is decided (and tested) in one place.
 */

import type { PlannedLine } from "./changes";
import { type CookingView, isDone, type StepLine, type StepNow, type Timer } from "./cooking";
import type { Dictionary, Recipe, RecipeLine } from "./data";
import { daysUntil, type IsoDate, MONTH_SHORT, WEEKDAY_SHORT, weekday, ymd } from "./dates";
import type { GroceryAisle, GroceryLine } from "./grocery";
import type { Mark } from "./own";
import { type Extra, isItem, type MealEntry } from "./plan";
import type { CountSpec, StepUse, Tool } from "./schema";
import { type Step, toolsOf } from "./steps";
import { labelFor } from "./units";

/** At most `max` decimals, trailing zeros dropped: 1.50 → "1.5", 2.00 → "2", 0.333 → "0.33". */
export function trimDecimals(n: number, max: number): string {
	const s = n.toFixed(max);
	return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
}

/**
 * A quantity as authored in a recipe: at most two decimals, then the unit (or
 * the recipe's own word: "1 ball"), or the ingredient's piece label for counts
 * ("3 cloves"), or nothing ("4").
 */
export function formatQuantity(amount: number, unit: string, count: CountSpec | undefined): string {
	const num = trimDecimals(amount, 2);
	if (unit !== "pcs") return `${num} ${unit}`;
	const label = labelFor(count, amount);
	return label ? `${num} ${label}` : num;
}

/**
 * The amount column of a recipe line, rescaled from the recipe's servings to
 * `servings`. "To taste" never scales.
 */
export function formatLineAmount(
	line: RecipeLine,
	servings: number,
	recipeServings: number,
): string {
	if (line.amount === null || line.unit === null) return "to taste";
	return formatQuantity((line.amount * servings) / recipeServings, line.unit, line.count);
}

/**
 * Mass or volume with a step up to the large unit at 1000, decided after
 * rounding (999.6 g is "1 kg", not "1000 g"). Something is never shown as 0.
 */
function scaled(amount: number, small: string, big: string): string {
	const rounded = amount < 10 ? Math.round(amount * 10) / 10 : Math.round(amount);
	if (rounded >= 1000) return `${trimDecimals(amount / 1000, 2)} ${big}`;
	if (rounded === 0 && amount > 0) return `0.1 ${small}`;
	return `${trimDecimals(rounded, 1)} ${small}`;
}

/**
 * A summed grocery amount in shop-friendly numbers: g below 1 kg (one decimal
 * under 10 g) then kg; ml and l likewise; pieces rounded up to whole items and
 * labelled ("2 cans"), bare without a label ("4").
 */
export function formatGroceryAmount(
	amount: number,
	line: Pick<GroceryLine, "unit" | "count">,
): string {
	if (line.unit === "g") return scaled(amount, "g", "kg");
	if (line.unit === "ml") return scaled(amount, "ml", "l");
	const n = Math.max(0, Math.ceil(amount - 1e-6));
	const label = labelFor(line.count, n);
	return label ? `${n} ${label}` : String(n);
}

/**
 * A summed quantity that doesn't convert into the shopping unit, beside the
 * total: grams and ml like any amount ("60 g"); tsp, tbsp and cups with up to
 * two decimals ("1.5 tbsp"); pieces and the recipe's own words rounded up to
 * whole ones, as there is no buying half a ball ("2 ball", "3").
 */
export function formatAside(
	aside: { unit: string; amount: number },
	count: CountSpec | undefined,
): string {
	const { unit, amount } = aside;
	if (unit === "g") return scaled(amount, "g", "kg");
	if (unit === "ml") return scaled(amount, "ml", "l");
	if (unit === "tsp" || unit === "tbsp" || unit === "cup")
		return `${trimDecimals(amount, 2)} ${unit}`;
	const n = Math.max(0, Math.ceil(amount - 1e-6));
	if (unit === "pcs") {
		const label = labelFor(count, n);
		return label ? `${n} ${label}` : String(n);
	}
	return `${n} ${unit}`;
}

/**
 * The quantity text of a grocery line: its amount, the quantities that don't
 * convert, any custom quantities and "to taste", joined with " + ", then
 * "(optional)". Empty when there is nothing to say.
 */
export function formatLineQuantity(line: GroceryLine): string {
	const parts: string[] = [];
	if (line.amount !== null) parts.push(formatGroceryAmount(line.amount, line));
	for (const aside of line.aside) parts.push(formatAside(aside, line.count));
	parts.push(...line.customQuantities);
	if (line.toTaste) parts.push("to taste");
	const out = parts.join(" + ");
	return line.optional ? `${out} (optional)`.trim() : out;
}

/** What a grocery line is for: the recipes that need it, and "extra". */
export function formatSources(line: GroceryLine): string {
	return [...line.sources, ...(line.extra ? ["extra"] : [])].join(", ");
}

/** What just happened to a line that left the list: "Dish soap: bought". */
export function formatCleared(line: Pick<GroceryLine, "name">, how: "bought" | "have"): string {
	return `${line.name}: ${how === "bought" ? "bought" : "have it"}`;
}

/** The whole list as plain text, for copying. */
export function formatText(aisles: readonly GroceryAisle[]): string {
	if (aisles.length === 0) return "No meals selected yet.";
	return aisles
		.map((aisle) =>
			[
				aisle.name,
				...aisle.lines.map((line) => {
					const quantity = formatLineQuantity(line);
					return quantity ? `- ${line.name}: ${quantity}` : `- ${line.name}`;
				}),
			].join("\n"),
		)
		.join("\n\n");
}

/** "N of M left to buy · <range> · <K meals>". */
export function formatSummary(left: number, total: number, range: string, meals: number): string {
	return `${left} of ${total} left to buy · ${range} · ${meals} ${meals === 1 ? "meal" : "meals"}`;
}

/** How many a recipe or a planned meal is for: "serves 4". */
export function formatServes(servings: number): string {
	return `serves ${servings}`;
}

/** The facts under a recipe's title: "25 min", "Italian", "serves 2", leaving out what it lacks. */
export function formatRecipeMeta(
	recipe: Pick<Recipe, "totalTime" | "cuisine" | "servings">,
): string[] {
	return [formatTotalTime(recipe), recipe.cuisine, formatServes(recipe.servings)].filter(
		(part): part is string => !!part,
	);
}

/** Total time as a short label ("40 min"), if any time is set. */
export function formatTotalTime(recipe: Pick<Recipe, "totalTime">): string | null {
	return recipe.totalTime === null ? null : `${recipe.totalTime} min`;
}

/** "10 min prep + 15 min cook", leaving out absent parts; empty when neither is set. */
export function formatTiming(recipe: Pick<Recipe, "prepTime" | "cookTime">): string {
	const parts: string[] = [];
	if (recipe.prepTime !== undefined) parts.push(`${recipe.prepTime} min prep`);
	if (recipe.cookTime !== undefined) parts.push(`${recipe.cookTime} min cook`);
	return parts.join(" + ");
}

/** A date as "Mon 27 Oct". */
export function formatDate(date: IsoDate): string {
	const [, month, day] = ymd(date);
	return `${WEEKDAY_SHORT[weekday(date)]} ${day} ${MONTH_SHORT[month - 1]}`;
}

/** A date with its year, and as a computer writes it: "Mon 27 Oct 2025 (2025-10-27)". */
export function formatFullDate(date: IsoDate): string {
	return `${formatDate(date)} ${ymd(date)[0]} (${date})`;
}

/** When a recipe was last cooked: "last cooked Mon 27 Oct 2025", or that nobody recorded it. */
export function formatLastCooked(date: IsoDate | undefined): string {
	return date ? `last cooked ${formatDate(date)} ${ymd(date)[0]}` : "last cooked: no record";
}

/** When a recipe was changed: "Mon 27 Oct", with the year once that is another one. */
export function formatChangedOn(date: IsoDate, today: IsoDate): string {
	const year = ymd(date)[0];
	return year === ymd(today)[0] ? formatDate(date) : `${formatDate(date)} ${year}`;
}

/** What a recipe's page says when it isn't simply the shared one: "Your version", "changed by Ada · Mon 27 Oct". */
export function formatMark(mark: Mark, today: IsoDate): { title: string; detail: string } {
	const title = {
		new: "Your recipe",
		version: "Your version",
		original: "The original again",
		unreadable: "The original: your version can’t be read",
		hidden: "Deleted from your recipes",
	}[mark.kind];
	const did = mark.kind === "new" && mark.version === 1 ? "added" : "changed";
	const detail = [
		mark.by && `${did} by ${mark.by}`,
		mark.date && formatChangedOn(mark.date, today),
	];
	return { title, detail: detail.filter(Boolean).join(" · ") };
}

/** Under a recipe's title: "Liked by Ada and Bob". */
export function formatLikedBy(names: readonly string[]): string {
	return `Liked by ${[names.slice(0, -1).join(", "), names.at(-1)].filter(Boolean).join(" and ")}`;
}

/** Beside a small heart, in a list: "Ada, Bob". */
export function formatHearts(names: readonly string[]): string {
	return names.join(", ");
}

/** Who deleted a recipe and when: "Ada · Mon 28 Dec". */
export function formatDeletedBy({ by, date }: Mark, today: IsoDate): string {
	return [by, date && formatChangedOn(date, today)].filter(Boolean).join(" · ");
}

/** A plan day as a label: "Today", "Tomorrow", otherwise "Mon 27 Oct". */
export function formatDay(date: IsoDate, today: IsoDate): string {
	const ahead = daysUntil(today, date);
	return ahead === 0 ? "Today" : ahead === 1 ? "Tomorrow" : formatDate(date);
}

/** `formatDay` for use mid-sentence ("Added to tomorrow"). */
export function formatDayInline(date: IsoDate, today: IsoDate): string {
	const ahead = daysUntil(today, date);
	return ahead === 0 || ahead === 1 ? formatDay(date, today).toLowerCase() : formatDay(date, today);
}

/** A day in a few letters: "today", "Fri 31", with its month when that is over two weeks away. */
export function formatDayShort(date: IsoDate, today: IsoDate): string {
	const ahead = daysUntil(today, date);
	if (ahead === 0) return "today";
	return ahead > 14 ? formatDate(date) : `${WEEKDAY_SHORT[weekday(date)]} ${ymd(date)[2]}`;
}

/** When a recipe is planned: "today", "Fri 31", "Fri 31 +1" when it is there once more. */
export function formatPlannedOn(dates: readonly IsoDate[], today: IsoDate): string {
	const [first, ...more] = dates;
	if (first === undefined) return "";
	return formatDayShort(first, today) + (more.length > 0 ? ` +${more.length}` : "");
}

/**
 * The plan's heading above the first day of a week: "next week", then "week of 2 Nov".
 * `null` for any other day, and for the week that today is in.
 */
export function formatWeekStart(date: IsoDate, today: IsoDate): string | null {
	const ahead = daysUntil(today, date);
	if (weekday(date) !== 0 || ahead <= 0) return null;
	if (ahead <= 7) return "next week";
	const [, month, day] = ymd(date);
	return `week of ${day} ${MONTH_SHORT[month - 1]}`;
}

/**
 * The days a grocery list covers: "Today", "Today – Tomorrow", "Sun 25 – Sat 31",
 * with the month when the range ends in another month ("Today – Wed 20 Jan").
 */
export function formatRange(from: IsoDate, to: IsoDate, today: IsoDate): string {
	const [fromYear, fromMonth] = ymd(from);
	const [toYear, toMonth] = ymd(to);
	const months = fromYear !== toYear || fromMonth !== toMonth;
	const short = (date: IsoDate) => {
		const ahead = daysUntil(today, date);
		if (ahead === 0) return "Today";
		if (ahead === 1) return "Tomorrow";
		const [, month, dayOfMonth] = ymd(date);
		const name = `${WEEKDAY_SHORT[weekday(date)]} ${dayOfMonth}`;
		return months ? `${name} ${MONTH_SHORT[month - 1]}` : name;
	};
	return to <= from ? short(from) : `${short(from)} – ${short(to)}`;
}

/** A count with its noun: "1 meal", "3 meals", "0 recipes". */
export function formatCount(n: number, singular: string, plural = `${singular}s`): string {
	return `${n} ${n === 1 ? singular : plural}`;
}

/** What happens to the planned ones among recipes that are deleted; empty when none is. */
export function formatPlannedStay(
	planned: readonly { title: string; dates: readonly IsoDate[] }[],
	today: IsoDate,
): string {
	const [first, ...more] = planned;
	if (!first) return "";
	return more.length > 0
		? `${planned.length} of them are planned: they stay there, with their shopping.`
		: `${first.title} is planned ${formatPlannedOn(first.dates, today)}: it stays there, with its shopping.`;
}

/** The recipe list's caption: "12 of 25". */
export function formatShown(shown: number, total: number): string {
	return `${shown} of ${total}`;
}

/** The filter button: "Filters", or "Filters · 2" when some are active. */
export function formatFiltersButton(active: number): string {
	return active === 0 ? "Filters" : `Filters · ${active}`;
}

/** The filter sheet's confirm button: "Show 12 recipes", "Show 1 recipe". */
export function formatShowRecipes(n: number): string {
	return `Show ${formatCount(n, "recipe")}`;
}

/** A filter option with what it would give: "Italian 6". */
export function formatOption(label: string, count: number): string {
	return `${label} ${count}`;
}

/** What is left to buy: "3 to buy", "all bought". */
export function formatToBuy(left: number): string {
	return left === 0 ? "all bought" : `${left} to buy`;
}

/** The same, for one meal by name: "3 to buy for Lasagna". */
export function formatToBuyFor(left: number, title: string): string {
	return `${formatToBuy(left)} for ${title}`;
}

/** What one meal still needs, of all it needs: "3 of 14 to buy", "all bought". */
export function formatNeeds(left: number, total: number): string {
	return left === 0 ? formatToBuy(0) : `${left} of ${formatToBuy(total)}`;
}

/** Beside what a meal needs: what the grocery list says, when it differs ("113 g on the list"). */
export function formatOnList(own: GroceryLine, listed: GroceryLine): string {
	const all = formatLineQuantity(listed);
	return all === "" || all === formatLineQuantity(own) ? "" : `${all} on the list`;
}

/** The plan's caption: "8 meals · 42 to buy", "8 meals · all bought", "0 meals". */
export function formatPlanCaption(meals: number, left: number, total: number): string {
	const count = formatCount(meals, "meal");
	return total === 0 ? count : `${count} · ${formatToBuy(left)}`;
}

/** The receipt's header line: "resolved from 8 meals". */
export function formatResolvedFrom(meals: number): string {
	return `resolved from ${formatCount(meals, "meal")}`;
}

/** The receipt's total: "40 / 43". */
export function formatLeft(left: number, total: number): string {
	return `${left} / ${total}`;
}

/** A meal whose recipe this build doesn't know (a link from a newer version). */
export function formatUnknownRecipe(id: string): string {
	return `Unknown recipe (${id})`;
}

/** The toast after adding a recipe to a day: "Added to tomorrow", "Added to tomorrow · serves 5". */
export function formatAddedTo(
	date: IsoDate,
	today: IsoDate,
	servings: number | null = null,
): string {
	const added = `Added to ${formatDayInline(date, today)}`;
	return servings === null ? added : `${added} · serves ${servings}`;
}

/** The toast after moving a meal: "Moved to Fri 31 Oct". */
export function formatMovedTo(date: IsoDate, today: IsoDate): string {
	return `Moved to ${formatDayInline(date, today)}`;
}

/** A step's number in a recipe: "1", "2". */
export function formatStepNumber(index: number): string {
	return String(index + 1);
}

/** How long a step takes: "5 min", "35–40 min", "4 h". */
function formatMinutes(from: number, to: number | undefined): string {
	const range = (unit: string, per: number) =>
		`${[from, ...(to === undefined ? [] : [to])].map((n) => trimDecimals(n / per, 2)).join("–")} ${unit}`;
	return from >= 60 && from % 60 === 0 && (to ?? 0) % 60 === 0 ? range("h", 60) : range("min", 1);
}

/** How long what a step made can wait: "can wait 20 min", "can't wait". */
function formatHold(minutes: number): string {
	return minutes === 0 ? "can't wait" : `can wait ${formatMinutes(minutes, undefined)}`;
}

/** What a step says beside its text: "Béchamel · oven 200 °C · 35–40 min · until golden". Empty for most. */
export function formatStepDetails(step: Step): string {
	return [
		step.preparation ?? "",
		step.oven === undefined ? "" : `oven ${step.oven} °C`,
		step.time === undefined ? "" : formatMinutes(step.time.minutes, step.time.max_minutes),
		step.until === undefined ? "" : `until ${step.until}`,
		step.hold === undefined ? "" : formatHold(step.hold),
	]
		.filter(Boolean)
		.join(" · ");
}

/** The same in the form that edits a recipe: "9–11 min, hands-off · Spaghetti, Salt". */
export function formatStepUses({ time, uses = [] }: Step, dictionary: Dictionary): string {
	const minutes = time ? formatMinutes(time.minutes, time.max_minutes) : "";
	return [
		[minutes, time?.hands_off && "hands-off"].filter(Boolean).join(", "),
		uses.map(({ ingredient }) => dictionary.entries.get(ingredient)?.name ?? ingredient).join(", "),
	]
		.filter(Boolean)
		.join(" · ");
}

/** How much of an ingredient a step uses, when it isn't simply all: "yolks", "50%". */
export function formatUse({ share, note }: StepUse): string {
	return [note, share && `${trimDecimals(share * 100, 0)}%`].filter(Boolean).join(", ");
}

/** What a step has for cooking mode beside its text, time and ingredients: "needs: pot", "until: al dente". */
export function formatKeptDetails(
	step: Pick<Step, "preparation" | "tools" | "oven" | "until" | "hold"> & {
		timer?: string | undefined;
	},
): string[] {
	const { preparation, tools, oven, until, hold, timer } = step;
	return [
		preparation && `part of: ${preparation}`,
		tools && `needs: ${formatTools(toolsOf([{ text: "", tools }]))}`,
		oven !== undefined && `oven: ${oven} °C`,
		timer && `timer: ${timer}`,
		until && `until: ${until}`,
		hold !== undefined && formatHold(hold),
	].filter((line): line is string => !!line);
}

/** Steps by number: "step 2", "steps 2, 5 and 7". */
export function formatSteps(numbers: readonly number[]): string {
	const [last, ...before] = numbers.toReversed();
	if (last === undefined) return "";
	return before.length === 0
		? `step ${last}`
		: `steps ${before.toReversed().join(", ")} and ${last}`;
}

/** What saving a form would change: "2 changes: Guanciale 150 g → 200 g; step 5 changed". */
export function formatFormChanges(changes: readonly string[]): string {
	if (changes.length === 0) return "Nothing changed yet";
	return `${formatCount(changes.length, "change")}: ${changes.join("; ")}`;
}

/** What saving a new recipe would add: "New recipe: 5 ingredients, 3 steps". */
export function formatNewRecipe(ingredients: number, steps: number): string {
	return `New recipe: ${formatCount(ingredients, "ingredient")}, ${formatCount(steps, "step")}`;
}

/** What is wrong with a form: the first of it, and how much more there is. */
export function formatProblems(problems: readonly string[]): string {
	const [first = "", ...more] = problems;
	return more.length === 0 ? first : `${first} (and ${more.length} more)`;
}

const TOOL_NAMES: Record<Tool, readonly [one: string, more: string]> = {
	pot: ["pot", "pots"],
	saucepan: ["saucepan", "saucepans"],
	pan: ["pan", "pans"],
	griddle: ["griddle pan", "griddle pans"],
	baking_dish: ["baking dish", "baking dishes"],
	baking_tray: ["baking tray", "baking trays"],
	cake_tin: ["cake tin", "cake tins"],
	bowl: ["bowl", "bowls"],
	blender: ["blender", "blenders"],
	mixer: ["electric mixer", "electric mixers"],
};

/** What to have ready: "oven 180 °C, pot, 2 bowls". Empty when the steps don't say. */
export function formatEquipment(steps: readonly Step[]): string {
	const oven = [...new Set(steps.flatMap(({ oven }) => oven ?? []))];
	return [
		...(oven.length > 0 ? [`oven ${oven.join(" and ")} °C`] : []),
		formatTools(toolsOf(steps)),
	]
		.filter(Boolean)
		.join(", ");
}

/** "pot, 2 bowls". */
function formatTools(tools: ReadonlyMap<Tool, number>): string {
	return [...tools]
		.map(([tool, n]) => (n === 1 ? TOOL_NAMES[tool][0] : `${n} ${TOOL_NAMES[tool][1]}`))
		.join(", ");
}

/** An extra as listed under the grocery list: its name and what was asked for. */
export function formatExtra(
	extra: Extra,
	dictionary: Dictionary,
): { name: string; quantity: string } {
	if (extra.kind === "custom") return { name: extra.name, quantity: extra.quantity ?? "" };
	const name = dictionary.entries.get(extra.key)?.name ?? extra.key;
	if (extra.amount === undefined) return { name, quantity: "" };
	return { name, quantity: [trimDecimals(extra.amount, 2), extra.unit].filter(Boolean).join(" ") };
}

/**
 * What a planned meal says beside its title: "serves 6", "changed"; for an
 * extra on a day, how much of it, and "plan only" when it is not to be bought.
 */
export function formatMealDetails(meal: MealEntry, dictionary: Dictionary): string[] {
	if (isItem(meal)) {
		const { quantity } = formatExtra(meal.item, dictionary);
		return [...(quantity ? [quantity] : []), ...(meal.buy ? [] : ["plan only"])];
	}
	return [
		...(meal.servings === undefined ? [] : [formatServes(meal.servings)]),
		...(meal.changes?.length ? ["changed"] : []),
	];
}

/**
 * The amount column of a planned meal's line: like a recipe line, except that a
 * freely typed ingredient shows its quantity as written (and nothing when it has none).
 */
export function formatPlannedAmount(
	line: PlannedLine,
	servings: number,
	recipeServings: number,
): string {
	if (line.free) return line.free.quantity ?? "";
	return formatLineAmount(line, servings, recipeServings);
}

/** What was changed about a planned meal's ingredient line: "instead of Scallion", "added", "changed". */
export function formatLineChange(line: PlannedLine): string | null {
	if (line.change === "swap") return `instead of ${line.instead?.name ?? "another"}`;
	if (line.change === "add") return "added";
	if (line.change === "set") return "changed";
	return null;
}

/**
 * Everything that was changed about a planned meal, in words: "without Onion",
 * "Tofu 200 g instead of Egg", "with Lemon 1", "Salt to taste".
 */
export function formatChanges(
	{ lines, skipped }: { lines: readonly PlannedLine[]; skipped: readonly RecipeLine[] },
	servings: number,
	recipeServings: number,
): string {
	const changed = lines.flatMap((line) => {
		if (!line.change) return [];
		const what = `${line.name} ${formatPlannedAmount(line, servings, recipeServings)}`.trim();
		if (line.change === "swap") return [`${what} ${formatLineChange(line)}`];
		return [line.change === "add" ? `with ${what}` : what];
	});
	return [...skipped.map((line) => `without ${line.name}`), ...changed].join(", ");
}

/** A recipe opened from a planned meal: "As planned for tomorrow". */
export function formatPlannedFor(date: IsoDate, today: IsoDate): string {
	return `As planned for ${formatDayInline(date, today)}`;
}

/** What a step of the dish being cooked uses of an ingredient: "160 g", "part of 1 bunch". */
export function formatStepAmount(
	{ line, share }: StepLine,
	servings: number,
	recipeServings: number,
): string {
	if (share === 1) return formatPlannedAmount(line, servings, recipeServings);
	if (line.free) return line.free.quantity ? `part of ${line.free.quantity}` : "";
	return formatLineAmount(line, servings * share, recipeServings);
}

/** Time left on a timer: "4:10", "1:30:00"; once it is done, how long ago: "+0:40". */
export function formatClock(ms: number): string {
	const seconds = Math.abs(Math.ceil(ms / 1000));
	const two = (n: number) => String(n).padStart(2, "0");
	const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
	return `${ms <= -1000 ? "+" : ""}${h > 0 ? `${h}:${two(m)}` : m}:${two(s)}`;
}

/** A length of time to be read aloud: "3 min 40 s", "1 h 20 min". */
export function formatSpokenTime(ms: number): string {
	const seconds = Math.round(ms / 1000);
	const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
	const parts = h > 0 ? [`${h} h`, m > 0 && `${m} min`] : [m > 0 && `${m} min`, s > 0 && `${s} s`];
	return parts.filter(Boolean).join(" ") || "0 s";
}

/** Of a step that can't be done yet: "Waits for: Add the passata, Warm the milk". */
export function formatWaitsFor(names: readonly string[]): string {
	return `Waits for: ${names.join(", ")}`;
}

/** How far a preparation or a dish is: "4 of 5 done". */
export function formatDoneOf(steps: readonly Pick<StepNow, "state">[]): string {
	return `${steps.filter(({ state }) => state === "done").length} of ${steps.length} done`;
}

/** Under a step in the tree: "✓", the time left, "Ready · 3 min", "10 min". */
export function formatStepState({ state, step, timer }: StepNow, now: number): string {
	if (state === "done") return "✓";
	if (timer) return formatClock(timer.ends - now);
	const time = step.time ? formatMinutes(step.time.minutes, step.time.max_minutes) : "";
	return [state === "ready" ? "Ready" : "", time].filter(Boolean).join(" · ");
}

/** The button that starts a timer: "Start 18:00". */
export function formatStartTimer(minutes: number): string {
	return `Start ${formatClock(minutes * 60_000)}`;
}

/** Above a step: "Step 3 of 12 · Ragù". */
export function formatStepOf(number: number, steps: number, preparation = ""): string {
	return [`Step ${number} of ${steps}`, preparation].filter(Boolean).join(" · ");
}

/** What to have an eye on in a step: "oven 180 °C · 35–40 min · baking dish". */
export function formatStepSetup({ oven, time, tools = [] }: Step): string {
	return [
		oven === undefined ? "" : `oven ${oven} °C`,
		time === undefined ? "" : formatMinutes(time.minutes, time.max_minutes),
		formatTools(toolsOf([{ text: "", tools }])),
	]
		.filter(Boolean)
		.join(" · ");
}

/** The same on a card, with its number: "Step 7 · 3 min · saucepan". */
export function formatStepCard(number: number, step: Step): string {
	return [`Step ${number}`, formatStepSetup(step)].filter(Boolean).join(" · ");
}

/** The dish being cooked, on other screens: "Lasagna · 4 of 12 done". */
export function formatCookingAt({
	recipe,
	gettingOut,
	steps,
}: Pick<CookingView, "recipe" | "gettingOut" | "steps">): string {
	return `${recipe.title} · ${gettingOut ? "getting ready" : formatDoneOf(steps)}`;
}

/** With it, the timer that matters most: one that is done, or else the first that will be. */
export function formatNextTimer(
	timers: readonly Timer[],
	now: number,
): { name: string; left: string } | null {
	const [first] = [...timers].sort((a, b) => a.ends - b.ends);
	if (!first) return null;
	const left = isDone(first, now) ? "is done" : `${formatClock(first.ends - now)} left`;
	return { name: first.name, left };
}

/** An amount as typed into a field: at most two decimals, no unit. Empty for "to taste". */
export function formatAmountInput(amount: number | null): string {
	return amount === null ? "" : trimDecimals(amount, 2);
}

/** What the header says without a connection: how many changes the other phone can't see yet. */
export function formatOffline(waiting: number): string {
	return waiting === 0 ? "offline" : `offline · ${waiting} to send`;
}

/** Told once to whoever changed something on a phone that heard of a reset only later. */
export function formatDropped(changes: number): string {
	const were = changes === 1 ? "was" : "were";
	return `Everything was reset for the household. ${formatCount(changes, "change")} made on this phone before it heard of that ${were} dropped.`;
}

/** What a phone says once when it shows another household than before. */
export function formatMoved(household: string | null): string {
	return `This phone is now in ${household ?? "another household"}. What it had from the household before isn't shown or sent here.`;
}

/** What someone reads in a household where nothing was ever planned. */
export function formatWelcome(household: string | null, name: string | undefined): string {
	return `Welcome to ${household ?? "menu.lock"}${name ? `, ${name}` : ""}.`;
}

/** What a reset leaves; without the numbers when they can't be had. */
export function formatKept(history: { cooked: number; bought: number } | null): string {
	return history
		? `Kept: ${formatCount(history.cooked, "meal")} cooked and ${formatCount(history.bought, "thing")} bought.`
		: "Kept: the meals you cooked and the things you bought.";
}

/** Told by the server, in the app, while it leaves what is stored alone (worker/household.ts). */
export const STOPPED = "The shared plan can't be read right now.";

/** The same, to an AI app. */
export const STOPPED_ANSWER = `${STOPPED} Nothing was read or changed, and trying again won't help until it is repaired. Tell the person to let whoever runs menu.lock know. Each phone still has the plan and keeps what is changed on it.`;

/** Told to an AI app when something stored can't be read (readShared.ts); nothing when all can. */
export function formatMissing(missing: readonly string[]): string {
	if (missing.length === 0) return "";
	return `Tell the person that something stored couldn't be read and was left out: ${missing.join("; ")}. Unless it is there again by now, ask whether to put it back.`;
}

/**
 * Told to someone who is signed in but gets nothing, in the app and by an AI app.
 * `mistakes`: the entries of the list that have one, for whoever keeps it.
 */
/** Why someone sees nothing of their household when their phone can't keep which one it is. */
export const CANT_MOVE =
	"This browser doesn't let menu.lock keep anything, so it can't open your household. Allow it to store data for this site, and open it again.";

export function formatNotListed(
	email: string,
	why: "missing" | "unreadable" | "unclear" | "unlisted",
	mistakes: number[],
): string {
	const reason = {
		missing: "the list of people is missing",
		unreadable: "the list of people can't be read",
		unclear: "two people on the list have that address",
		unlisted: "that address is not on the list of people",
	}[why];
	const where =
		mistakes.length === 0
			? ""
			: ` (There is a mistake in ${mistakes.length === 1 ? "entry" : "entries"} ${mistakes.join(", ")} of the list.)`;
	return `You are signed in as ${email}, but ${reason}. Ask whoever runs menu.lock to fix it.${where}`;
}
