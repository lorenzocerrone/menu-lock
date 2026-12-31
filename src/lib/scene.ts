/**
 * The picture of a step in cooking mode: the tool it happens in, and what goes into it. A step
 * says both in its details; one that is only text is guessed from its words.
 */
import type { Tool } from "./schema";
import type { Step } from "./steps";

/** What can be drawn: every tool of a step, and what steps without one happen on or in. */
export type SceneTool = Tool | "board" | "grater" | "plate" | "oven" | "fridge" | "clock";

export type Scene = {
	tool: SceneTool;
	/** Dictionary keys, the most telling first; at most three fit. */
	foods: string[];
	/** On the heat: it steams. */
	hot: boolean;
};

/** In nearly every step, so they say little about this one. */
const PLAIN = new Set(["salt", "black_pepper", "olive_oil", "vegetable_oil"]);

const OVEN = /^(bake|roast)\b|\bin the oven\b/i;
const FRIDGE = /\b(chill|fridge|refrigerate)\b/i;
const WAIT = /^(leave|let) (it|them|the \w+) (to )?(rest|cool|stand|sit)\b|^(rest|wait)\b/i;
const GRATE = /^(finely )?(grate|zest|shave)\b/i;
const CUT =
	/\b(chop|slice|cut|dice|halve|quarter|trim|peel|mince|shred|crumble|juice|crush|grate|shave|tear|pound|skin)\b/i;
const OFF_HEAT = /\boff the heat\b|\b(rest|cool)\b/i;
/** Words that give a tool away, for a step that names none. The first that fits. */
const GUESSES: readonly [RegExp, SceneTool][] = [
	[/\b(blend|blitz|purée|puree)\b/i, "blender"],
	[/\b(boil|simmer|broth|stock)\b/i, "pot"],
	[/\b(fry|sauté|saute|sear|brown|soften|toast)\b/i, "pan"],
	[/\b(mix|whisk|beat|stir|toss|combine|knead|fold|soak|marinate)\b/i, "bowl"],
];
const HOT = new Set<SceneTool>(["pot", "pan", "saucepan", "griddle"]);

function toolFor({ text, tools = [] }: Step): SceneTool {
	if (OVEN.test(text)) return "oven";
	if (FRIDGE.test(text)) return "fridge";
	if (WAIT.test(text)) return "clock";
	// The one that says most about what is done: a bowl is only what is whisked in.
	const named = tools.find((tool) => tool === "mixer" || tool === "blender") ?? tools[0];
	if (named) return named;
	if (GRATE.test(text)) return "grater";
	// A cut is what the hands do, whatever comes after it.
	if (CUT.test(text)) return "board";
	return GUESSES.find(([words]) => words.test(text))?.[1] ?? "plate";
}

/** Of what is used, the few things that say most about it, in the order given. */
export function tellingFoods(keys: readonly string[], most: number): string[] {
	return [...keys.filter((key) => !PLAIN.has(key)), ...keys.filter((key) => PLAIN.has(key))].slice(
		0,
		most,
	);
}

export function sceneOf(step: Step): Scene {
	const tool = toolFor(step);
	const foods = tellingFoods(
		(step.uses ?? []).map(({ ingredient }) => ingredient),
		3,
	);
	return { tool, foods, hot: HOT.has(tool) && !OFF_HEAT.test(step.text) };
}
