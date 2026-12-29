/**
 * Cooking mode (docs/ROADMAP.md, step K): the one dish the household is cooking, the step it is
 * at and its timers. It is shared like the plan and changes only through edits.ts, which have the
 * name, the step or the time it becomes, never "the next one".
 */
import { applyChanges, type PlannedLine } from "./changes";
import type { Data, Recipe, RecipeLine } from "./data";
import { addDays, type IsoDate } from "./dates";
import { type EntryId, findMeal, isItem, type Plan } from "./plan";
import { neededFor, type Step } from "./steps";

/** `ends`: when it is done, in milliseconds since 1970, so it runs the same on every screen. */
export type Timer = { name: string; ends: number };

export type Cooking = {
	id: EntryId;
	/** The day it was started. */
	date: IsoDate;
	recipe: string;
	/** The planned meal it is for, whose changes to the ingredients count. */
	meal?: EntryId;
	servings: number;
	/** 0: getting everything out. 1 is the recipe's first step. */
	step: number;
	/** In the order they were started. Their names are all different. */
	timers: Timer[];
};

/** More than any dinner has. The oldest one goes. */
const MAX_TIMERS = 20;
/** A timer nobody was there to hear rings for this long. */
const RING_MS = 10 * 60_000;
const MINUTE_MS = 60_000;

/** A session that was forgotten ends at the end of the next day. */
export const isOver = (cooking: Cooking, today: IsoDate) => addDays(cooking.date, 1) < today;

/** Start a timer, or change the one of that name. */
export function withTimer(cooking: Cooking, timer: Timer): Cooking {
	const at = cooking.timers.findIndex(({ name }) => name === timer.name);
	if (at >= 0 && cooking.timers[at]?.ends === timer.ends) return cooking;
	const timers =
		at >= 0 ? cooking.timers.with(at, timer) : [...cooking.timers, timer].slice(-MAX_TIMERS);
	return { ...cooking, timers };
}

export function withoutTimer(cooking: Cooking, name: string): Cooking {
	const timers = cooking.timers.filter((timer) => timer.name !== name);
	return timers.length === cooking.timers.length ? cooking : { ...cooking, timers };
}

/** When a timer ends after so many minutes more, or fewer. One that is done goes on from now. */
export function movedEnd(timer: Timer, minutes: number, now: number): number {
	return Math.max(now, Math.max(timer.ends, now) + minutes * MINUTE_MS);
}

export const endAfter = (minutes: number, now: number) => now + minutes * MINUTE_MS;

export const isDone = (timer: Timer, now: number) => timer.ends <= now;

/** Whether a timer is done and nobody has seen to it. */
export function isRinging(timers: readonly Timer[], now: number): boolean {
	return timers.some((timer) => isDone(timer, now) && now - timer.ends < RING_MS);
}

/** About as much as fits beside the time left. */
const MAX_NAME = 28;
/** Where a name stops once it says what is done to what, and what it never ends in. */
const LINK = /^(?:and|at|for|from|in|into|on|or|then|to|until|with)$/i;
const LOOSE_END = /\s+(?:a|an|and|at|for|from|in|into|of|on|or|the|then|to|until|with)$/i;

/** What a step is, in its first words: "Whisk in the warm milk", "Crisp the guanciale". */
function firstWords(text: string): string {
	const [clause = ""] = text.split(/[.,;:(]/);
	let name = "";
	for (const [i, word] of clause.trim().split(/\s+/).entries()) {
		if (i >= 3 && LINK.test(word)) break;
		if (name !== "" && name.length + 1 + word.length > MAX_NAME) break;
		name = `${name} ${word}`.trim();
	}
	while (LOOSE_END.test(name)) name = name.replace(LOOSE_END, "");
	return name;
}

/**
 * What the timer of a step is called: as the recipe says, or else what the step is. Two steps
 * share a timer only when the recipe gives them the same name ("Potatoes", before and after turning).
 */
export function timerName(steps: readonly Step[], number: number): string {
	const nameOf = ({ text, time }: Step) => time?.timer ?? firstWords(text);
	const step = steps[number - 1];
	if (!step) return "";
	const name = nameOf(step);
	const taken = steps.some((other) => other !== step && nameOf(other) === name);
	return name === "" || (taken && !step.time?.timer) ? `${name} (step ${number})`.trim() : name;
}

/**
 * The timers a step has to wait for: those still running of the steps it needs. A step is done when
 * the cooking has moved on from it and its timer, if it was started, has ended or was stopped.
 */
export function waitsFor(
	steps: readonly Step[],
	number: number,
	timers: readonly Timer[],
	now: number,
): Timer[] {
	const names = new Set(neededFor(steps, number).map((n) => timerName(steps, n)));
	return timers.filter((timer) => names.has(timer.name) && !isDone(timer, now));
}

export type CookingView = {
	recipe: Recipe;
	/** The ingredients as the planned meal has them. */
	lines: PlannedLine[];
	skipped: RecipeLine[];
	/** The step it is at: 0 to the number of steps, also when the recipe has fewer by now. */
	step: number;
};

/**
 * The dish as it is being cooked; `null` for a recipe this app doesn't know. `plans`: where to
 * look for its meal, as the plan shown has no past days and it may be after midnight.
 */
export function viewCooking(
	cooking: Cooking,
	plans: readonly Plan[],
	data: Data,
): CookingView | null {
	const recipe = data.recipeById.get(cooking.recipe);
	if (!recipe) return null;
	const { meal: id } = cooking;
	const meal = id && plans.map((plan) => findMeal(plan, id)).find(Boolean)?.meal;
	const changes = meal && !isItem(meal) && meal.recipe === recipe.id ? meal.changes : undefined;
	return {
		recipe,
		...applyChanges(recipe, changes, data.dictionary),
		step: Math.min(cooking.step, recipe.steps.length),
	};
}

/** An ingredient of a step. `share`: how much of the line, 1 for all of it. */
export type StepLine = { line: PlannedLine; share: number; note?: string; leftOut?: true };

/** What a step uses, after the changes of the planned meal. */
export function stepLines(
	step: Step,
	{ lines, skipped }: Pick<CookingView, "lines" | "skipped">,
): StepLine[] {
	return (step.uses ?? []).flatMap(({ ingredient, share = 1, note }): StepLine[] => {
		const line = lines.find(
			(line) => line.change !== "add" && (line.instead?.key ?? line.key) === ingredient,
		);
		const gone = line ? undefined : skipped.find(({ key }) => key === ingredient);
		const found = line ?? gone;
		if (!found) return [];
		const about = note ?? found.note;
		return [
			{
				line: found,
				share,
				...(about === undefined ? {} : { note: about }),
				...(gone ? { leftOut: true as const } : {}),
			},
		];
	});
}
