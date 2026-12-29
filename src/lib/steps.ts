/**
 * The steps of a recipe (docs/ROADMAP.md, step K). In a recipe file a step is plain text, or text
 * with details for cooking mode; here every step is the second kind, most of them without details.
 */
import type { RawStep, StepDetails, Tool } from "./schema";

/** `text` is what to do. The details add to it, and never repeat it. */
export type Step = StepDetails;

/** Shares are written with two decimals, so three thirds don't add up to exactly 1. */
const ROUNDING = 0.011;

/**
 * The steps as written. What can't be right is added to `problems`; what is only unusual, like an
 * ingredient that no step uses, is left to whoever writes the recipe (the add-recipe skill).
 */
export function resolveSteps(
	raw: readonly RawStep[],
	ingredients: ReadonlySet<string>,
	where: string,
	problems: string[],
): Step[] {
	/** The shares of each ingredient that earlier steps took. */
	const taken = new Map<string, number>();
	return raw.map((written, i) => {
		if (typeof written === "string") return { text: written };
		const at = `${where}, step ${i + 1}`;
		const here = new Set<string>();
		for (const { ingredient, share } of written.uses ?? []) {
			if (!ingredients.has(ingredient))
				problems.push(`${at}: "${ingredient}" is not among the recipe's ingredients`);
			if (here.has(ingredient)) problems.push(`${at}: "${ingredient}" is there twice`);
			here.add(ingredient);
			const before = taken.get(ingredient) ?? 0;
			// Only shares count: all of it may come again (broth is heated, then added).
			const total = before + (share ?? 0);
			if (before <= 1 + ROUNDING && total > 1 + ROUNDING)
				problems.push(`${at}: the shares of "${ingredient}" add up to more than all of it`);
			taken.set(ingredient, total);
		}
		const { minutes = 0, max_minutes: most } = written.time ?? {};
		if (most !== undefined && most <= minutes)
			problems.push(`${at}: "max_minutes" must be more than "minutes"`);
		return written;
	});
}

/** A step as in a recipe file: only text when there is nothing else. */
export function writtenStep(step: Step): RawStep {
	return Object.keys(step).length === 1 ? step.text : step;
}

/** What to get out for a recipe: each tool, as many as the step that needs most of them. */
export function toolsOf(steps: readonly Step[]): Map<Tool, number> {
	const needed = new Map<Tool, number>();
	for (const { tools = [] } of steps)
		for (const tool of new Set(tools)) {
			const count = tools.filter((one) => one === tool).length;
			needed.set(tool, Math.max(needed.get(tool) ?? 0, count));
		}
	return needed;
}

/**
 * The steps, by number, that must be done before this one: those before it of the same preparation,
 * and those before it that belong to none. One that belongs to none needs all before it.
 */
export function neededFor(steps: readonly Step[], number: number): number[] {
	const { preparation } = steps[number - 1] ?? {};
	return steps
		.slice(0, number - 1)
		.flatMap((step, i) =>
			!preparation || !step.preparation || step.preparation === preparation ? [i + 1] : [],
		);
}

/** Steps in order, one after the other. `preparation`: what they make; without one, where all meet. */
export type Lane = { preparation?: string; steps: number[] };

/**
 * The steps, by number, as they are drawn: stages one after the other, each with the preparations
 * that can overlap side by side. It says the same as `neededFor`: a stage waits for all before it.
 */
export function treeOf(steps: readonly Step[]): Lane[][] {
	const stages: Lane[][] = [];
	steps.forEach(({ preparation }, i) => {
		const lanes = stages.at(-1);
		const meet = lanes?.[0]?.preparation === undefined;
		if (!lanes || meet !== (preparation === undefined)) {
			stages.push([{ ...(preparation === undefined ? {} : { preparation }), steps: [i + 1] }]);
			return;
		}
		const lane = lanes.find((one) => one.preparation === preparation);
		if (lane) lane.steps.push(i + 1);
		else lanes.push({ preparation: preparation as string, steps: [i + 1] });
	});
	return stages;
}
