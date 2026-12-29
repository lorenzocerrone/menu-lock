/**
 * Cooking mode (docs/ROADMAP.md, step K): the one dish the household is cooking, which of its steps
 * are done and its timers. It is shared like the plan and changes only through edits.ts, which have
 * the name, the step or the time it becomes, never "the next one".
 */
import { applyChanges, type PlannedLine } from "./changes";
import type { Data, Recipe, RecipeLine } from "./data";
import { addDays, type IsoDate } from "./dates";
import type { Edit } from "./edits";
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
	/**
	 * The first step that isn't done: all before it are. 1 is the recipe's first; 0 is getting
	 * everything out. An older app shows only this one.
	 */
	step: number;
	/** Those after `step` that are done already, in order. */
	ahead?: number[];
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

/** No recipe has more steps. What is stored may say anything. */
const MAX_STEPS = 1000;

const at = (cooking: Cooking, step: number, ahead: readonly number[]): Cooking => {
	const { ahead: _, ...rest } = cooking;
	return { ...rest, step, ...(ahead.length > 0 ? { ahead: [...ahead] } : {}) };
};

/** Go to a step: all before it are done, and it is not. Only an older app goes further than 1. */
export function withStep(cooking: Cooking, step: number): Cooking {
	if (step === cooking.step) return cooking;
	return at(
		cooking,
		step,
		(cooking.ahead ?? []).filter((n) => n > step),
	);
}

/** Say that a step is done, or that it isn't. */
export function withMarked(cooking: Cooking, number: number, done: boolean): Cooking {
	const { ahead = [] } = cooking;
	const first = Math.max(1, cooking.step);
	if (done === (number < first || ahead.includes(number))) return cooking;
	if (!done) {
		if (number > first) {
			const left = ahead.filter((n) => n !== number);
			return at(cooking, first, left);
		}
		const between = Array.from(
			{ length: Math.min(first, MAX_STEPS) - number - 1 },
			(_, i) => number + 1 + i,
		);
		return at(cooking, number, [...between, ...ahead]);
	}
	const all = [...ahead, number].sort((a, b) => a - b);
	let step = first;
	while (all.includes(step)) step++;
	return at(
		cooking,
		step,
		all.filter((n) => n > step),
	);
}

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
const LINK = /^(?:and|at|before|for|from|in|into|on|or|then|to|until|with)$/i;
const LOOSE_END = /\s+(?:a|an|and|at|before|for|from|in|into|of|on|or|the|then|to|until|with)$/i;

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

/** What a step is called where there is no room for all of it. No two have the same name. */
export function stepName(steps: readonly Step[], number: number): string {
	const step = steps[number - 1];
	if (!step) return "";
	const name = firstWords(step.text);
	const taken = steps.some((other) => other !== step && firstWords(other.text) === name);
	return name === "" || taken ? `${name} (step ${number})`.trim() : name;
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

/** A step of the dish being cooked. It can be done when it is "ready"; "going" is with a timer. */
export type StepNow = {
	number: number;
	step: Step;
	name: string;
	state: "done" | "ready" | "going" | "waits";
	timer?: Timer;
	/** The steps to finish first, by name; not those that these need in turn. */
	waitsFor: string[];
};

export type CookingView = {
	recipe: Recipe;
	/** The ingredients as the planned meal has them. */
	lines: PlannedLine[];
	skipped: RecipeLine[];
	/** Before the first step. */
	gettingOut: boolean;
	steps: StepNow[];
	/** Timers that are of no step. */
	timers: Timer[];
};

function stepsNow(cooking: Cooking, steps: readonly Step[]): Pick<CookingView, "steps" | "timers"> {
	const numbers = steps.map((_, i) => i + 1);
	const done = new Set(
		numbers.filter((n) => n < cooking.step || (cooking.ahead ?? []).includes(n)),
	);
	const missing = (n: number) => neededFor(steps, n).filter((one) => !done.has(one));
	const timerOf = new Map<number, Timer>();
	const timers = cooking.timers.filter((timer) => {
		const called = numbers.filter((n) => timerName(steps, n) === timer.name);
		// One that was moved on from while its timer runs (an older app does that) isn't done yet.
		const of =
			called.find((n) => !done.has(n) && missing(n).length === 0) ??
			called.findLast((n) => done.has(n)) ??
			called[0];
		if (of === undefined) return true;
		done.delete(of);
		timerOf.set(of, timer);
		return false;
	});
	return {
		timers,
		steps: steps.map((step, i): StepNow => {
			const number = i + 1;
			const timer = timerOf.get(number);
			const first = done.has(number) ? [] : missing(number);
			const last = first.filter((n) => !first.some((m) => neededFor(steps, m).includes(n)));
			return {
				number,
				step,
				name: stepName(steps, number),
				state: done.has(number) ? "done" : timer ? "going" : first.length > 0 ? "waits" : "ready",
				...(timer ? { timer } : {}),
				waitsFor: last.map((n) => stepName(steps, n)),
			};
		}),
	};
}

/**
 * The steps that can be seen to now, the most urgent first: a timer that is done, then what needs
 * hands, then what only has to be waited for.
 */
export function nowToDo(steps: readonly StepNow[], now: number): StepNow[] {
	const urgency = ({ step, timer }: StepNow) =>
		!timer ? 1 : isDone(timer, now) ? 0 : step.time?.hands_off ? 2 : 1;
	return steps
		.filter(({ state }) => state === "ready" || state === "going")
		.sort((a, b) => urgency(a) - urgency(b) || a.number - b.number);
}

/**
 * What marking a step means: its timer goes too. One that isn't done after all takes those back
 * that needed it.
 */
export function markStep(
	{ id }: Pick<Cooking, "id">,
	{ steps, recipe }: Pick<CookingView, "steps" | "recipe">,
	number: number,
	done: boolean,
): Edit[] {
	const also = done
		? []
		: steps.filter((one) => neededFor(recipe.steps, one.number).includes(number));
	return [...steps.filter((one) => one.number === number), ...also].flatMap((one): Edit[] => [
		...(one.state === "waits" || (one.state !== "done" && !done)
			? []
			: [{ do: "markStep", id, step: one.number, done } as const]),
		...(one.timer ? [{ do: "clearTimer", id, name: one.timer.name } as const] : []),
	]);
}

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
		gettingOut: cooking.step === 0,
		...stepsNow(cooking, recipe.steps),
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
