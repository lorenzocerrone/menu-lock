/**
 * Cooking mode for an AI app (docs/ROADMAP.md, step K): what it asks for becomes the same edits as
 * a tap on the screen, and the answer can be read aloud. Everything asked for says what it becomes
 * ("step 5", "4 minutes from now"), so asking twice does no harm.
 */
import { type Answer, findRecipe, noSuchRecipe } from "./assistant";
import { applyChanges } from "./changes";
import {
	type Cooking,
	type CookingView,
	endAfter,
	isDone,
	isOver,
	stepLines,
	timerName,
	viewCooking,
	waitsFor,
} from "./cooking";
import type { Data } from "./data";
import type { IsoDate } from "./dates";
import { applyEdit, type Edit, type Shared } from "./edits";
import {
	formatEquipment,
	formatPlannedAmount,
	formatServes,
	formatSpokenTime,
	formatStepAmount,
	formatStepOf,
	formatStepSetup,
	formatWaitsFor,
} from "./format";
import { day, type EntryId, findMeal, isItem, type RecipeMeal } from "./plan";
import { neededFor, type Step } from "./steps";

export type CookingWish =
	| {
			do: "start";
			recipe?: string | undefined;
			meal?: EntryId | undefined;
			servings?: number | undefined;
			/** Also when another dish is being cooked. */
			replace?: boolean | undefined;
	  }
	| { do: "goTo"; step: number }
	/** Without a name it is the current step's timer; without minutes, as long as that step takes. */
	| { do: "setTimer"; name?: string | undefined; minutes?: number | undefined }
	| { do: "stopTimer"; name: string }
	| { do: "finish" };

type Planned = Answer & { edits: Edit[] };
/** `now` in milliseconds since 1970. */
type At = { today: IsoDate; now: number; data: Data };

const said = (text: string, edits: Edit[] = []): Planned => ({ text, edits });
const refused = (text: string): Planned => ({ text, edits: [], failed: true });

const NOTHING = "Nothing is being cooked. start_cooking starts a recipe.";
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What is being cooked, if it isn't one that was forgotten. */
const current = ({ cooking }: Shared, today: IsoDate): Cooking | undefined =>
	cooking && !isOver(cooking, today) ? cooking : undefined;

/** Where the cooking is. `whole`: with every step. */
export function describeCooking(shared: Shared, { today, now, data }: At, whole = false): Answer {
	const cooking = current(shared, today);
	if (!cooking) return { text: NOTHING };
	const view = viewCooking(cooking, [shared.plan], data);
	if (!view) return { text: `The recipe being cooked, "${cooking.recipe}", isn't known.` };
	const { recipe, step } = view;
	const { steps } = recipe;
	const next = steps[step];
	const waits = waitsFor(steps, step, cooking.timers, now);
	const parts = [
		`${recipe.title}, ${formatServes(cooking.servings)}`,
		step === 0 ? describeStart(cooking, view) : describeStep(cooking, view, step),
		waits.length > 0 ? `${formatWaitsFor(waits)}. Not to be started before.` : "",
		describeTimers(cooking, now),
		whole
			? steps.map((_, i) => describeStep(cooking, view, i + 1)).join("\n\n")
			: next
				? `Next is step ${step + 1}: ${next.text}`
				: "This is the last step.",
	];
	return { text: parts.filter(Boolean).join("\n\n") };
}

function describeStart({ servings }: Cooking, { recipe, lines, skipped }: CookingView): string {
	const equipment = formatEquipment(recipe.steps);
	const all = lines.map((line) => {
		const amount = formatPlannedAmount(line, servings, recipe.servings);
		return [`- ${line.name} ${amount}`.trim(), line.note].filter(Boolean).join(", ");
	});
	return [
		"Not at the first step yet: getting everything out.",
		...(equipment ? [`Have ready: ${equipment}`] : []),
		...all,
		...(skipped.length > 0 ? [`Left out: ${skipped.map(({ name }) => name).join(", ")}`] : []),
	].join("\n");
}

function describeStep({ servings }: Cooking, view: CookingView, number: number): string {
	const { recipe } = view;
	const step = recipe.steps[number - 1] as Step;
	const uses = stepLines(step, view).map((used) => {
		const what = [used.line.name, used.note].filter(Boolean).join(", ");
		return used.leftOut
			? `${what}: left out of this meal`
			: `${what}: ${formatStepAmount(used, servings, recipe.servings)}`;
	});
	const setup = formatStepSetup(step);
	return [
		`${formatStepOf(number, recipe.steps.length, step.preparation)}. ${step.text}`,
		...(step.until ? [`Until ${step.until}.`] : []),
		...(uses.length > 0 ? [`Uses ${uses.join("; ")}`] : []),
		...(setup ? [setup] : []),
		...(step.time ? [`Its timer is called "${timerName(recipe.steps, number)}".`] : []),
	].join("\n");
}

function describeTimers({ timers }: Cooking, now: number): string {
	if (timers.length === 0) return "No timers.";
	const each = timers.map((timer) => {
		const time = formatSpokenTime(Math.abs(timer.ends - now));
		return isDone(timer, now)
			? `${timer.name} is done, ${time} ago`
			: `${timer.name}, ${time} left`;
	});
	return `Timers: ${each.join("; ")}`;
}

/** A timer may also be asked for by its step: "step 6". */
function named(name: string, steps: readonly Step[]): string {
	const [, number] = /^step (\d+)$/i.exec(name.trim()) ?? [];
	return (number && timerName(steps, Number(number))) || name;
}

/** `newId` names what is started. */
export function planCooking(
	wish: CookingWish,
	shared: Shared,
	at: At,
	newId: () => EntryId,
): Planned {
	const { today, now, data } = at;
	if (wish.do === "start") return start(wish, shared, at, newId);
	const cooking = current(shared, today);
	if (!cooking) return wish.do === "finish" ? said(NOTHING) : refused(NOTHING);
	const { id } = cooking;
	const view = viewCooking(cooking, [shared.plan], data);
	const after = (first: string, edit: Edit) =>
		said(`${first}\n\n${describeCooking(applyEdit(shared, edit), at).text}`, [edit]);

	switch (wish.do) {
		case "finish":
			return said(`Finished: ${view?.recipe.title ?? cooking.recipe}. Its timers are gone.`, [
				{ do: "finishCooking", id },
			]);
		case "goTo": {
			const last = view?.recipe.steps.length ?? 0;
			if (wish.step > last)
				return refused(`Nothing was changed: there are ${last} steps, and it is at ${view?.step}.`);
			if (wish.step === view?.step)
				return said(`Already there.\n\n${describeCooking(shared, at).text}`);
			const from = view?.step === 0 ? "getting everything out" : `step ${view?.step}`;
			return after(`Moved from ${from}.`, { do: "goToStep", id, step: wish.step });
		}
		case "setTimer": {
			const number = view?.step ?? 0;
			const step = view?.recipe.steps[number - 1];
			const steps = view?.recipe.steps ?? [];
			const name = wish.name ? named(wish.name, steps) : step?.time && timerName(steps, number);
			if (!name)
				return refused("No timer was set: this step has no time. Give a name and the minutes.");
			// As it is called already: the steps say how long theirs take.
			const known = cooking.timers.find((timer) => same(timer.name, name));
			const index = [number - 1, ...steps.keys()].find((i) => {
				const one = steps[i];
				return one?.time && same(timerName(steps, i + 1), name);
			});
			const of = index === undefined ? undefined : steps[index];
			const minutes = wish.minutes ?? of?.time?.minutes;
			if (minutes === undefined)
				return refused(`No timer was set: say how many minutes "${name}" should have.`);
			if (known && wish.minutes === undefined && !isDone(known, now))
				return said(`Already running. ${describeTimers(cooking, now)}`);
			if (of && index !== undefined && (!known || isDone(known, now))) {
				const waits = waitsFor(steps, index + 1, cooking.timers, now);
				if (waits.length > 0)
					return refused(
						`No timer was started. ${formatWaitsFor(waits)}. If that is ready early, stop its timer first. ${describeTimers(cooking, now)}`,
					);
				const missing = neededFor(steps, index + 1).filter((n) => n >= number && n !== index + 1);
				if (missing.length > 0)
					return refused(
						`No timer was started: step ${index + 1} needs step ${missing[0]} first, and the cooking is at ${number === 0 ? "getting everything out" : `step ${number}`}.`,
					);
			}
			const called = known?.name ?? (of ? timerName(steps, (index ?? 0) + 1) : name.trim());
			const edit: Edit = {
				do: "setTimer",
				id,
				timer: { name: called, ends: Math.round(endAfter(minutes, now)) },
			};
			const changed = applyEdit(shared, edit).cooking ?? cooking;
			return said(`${known ? "Changed" : "Started"}: ${called}. ${describeTimers(changed, now)}`, [
				edit,
			]);
		}
		case "stopTimer": {
			const wanted = named(wish.name, view?.recipe.steps ?? []);
			const timer = cooking.timers.find(({ name }) => same(name, wanted));
			if (!timer)
				return said(`There is no timer called "${wish.name}". ${describeTimers(cooking, now)}`);
			const edit: Edit = { do: "clearTimer", id, name: timer.name };
			const changed = applyEdit(shared, edit).cooking ?? cooking;
			return said(`Stopped: ${timer.name}. ${describeTimers(changed, now)}`, [edit]);
		}
	}
}

function start(
	{ recipe: name, meal: ref, servings, replace }: Extract<CookingWish, { do: "start" }>,
	shared: Shared,
	at: At,
	newId: () => EntryId,
): Planned {
	const { today, data } = at;
	const { plan } = shared;
	let meal: RecipeMeal | undefined;
	if (ref !== undefined) {
		const found = findMeal(plan, ref)?.meal;
		if (!found)
			return refused(
				`Nothing was started: no planned meal has the id "${ref}". get_week has them.`,
			);
		if (isItem(found)) return refused("Nothing was started: that is an extra, not a recipe.");
		meal = found;
	}
	const wanted = meal?.recipe ?? name;
	if (wanted === undefined) return refused("Nothing was started: give a planned meal or a recipe.");
	const recipe = findRecipe(wanted, data);
	if (!recipe) return refused(`Nothing was started. ${noSuchRecipe(wanted, data)}`);
	// Today's meal is meant, with its changes, also when only the recipe is named.
	meal ??= day(plan, today).find(
		(entry): entry is RecipeMeal => !isItem(entry) && entry.recipe === recipe.id,
	);

	const now = current(shared, today);
	const people = servings ?? meal?.servings ?? recipe.servings;
	if (now?.recipe === recipe.id && (servings === undefined || servings === now.servings))
		return said(`Already being cooked.\n\n${describeCooking(shared, at).text}`);
	if (now && !replace) {
		const title = data.recipeById.get(now.recipe)?.title ?? now.recipe;
		return refused(
			`Nothing was started: ${title}, ${formatServes(now.servings)}, is being cooked. Ask whether to stop it, for everyone and with its timers; if so, ask again with replace.`,
		);
	}
	const edit: Edit = {
		do: "cook",
		cooking: {
			id: newId(),
			date: today,
			recipe: recipe.id,
			...(meal ? { meal: meal.id } : {}),
			servings: people,
			step: 0,
			timers: [],
		},
	};
	const changed = applyChanges(recipe, meal?.changes, data.dictionary);
	const note =
		changed.skipped.length > 0 || changed.lines.some((line) => line.change)
			? " It has the changes of the planned meal."
			: "";
	return said(`Started.${note}\n\n${describeCooking(applyEdit(shared, edit), at).text}`, [edit]);
}
