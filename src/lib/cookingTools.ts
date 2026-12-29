/**
 * Cooking mode for an AI app (docs/ROADMAP.md, step K): what it asks for becomes the same edits as
 * a tap on the screen, and the answer can be read aloud. Everything asked for says what it becomes
 * ("step 5 is done", "4 minutes from now"), so asking twice does no harm.
 */
import { type Answer, findRecipe, noSuchRecipe } from "./assistant";
import { applyChanges } from "./changes";
import {
	type Cooking,
	type CookingView,
	endAfter,
	isDone,
	isOver,
	markStep,
	nowToDo,
	type StepNow,
	stepLines,
	timerName,
	viewCooking,
} from "./cooking";
import type { Data } from "./data";
import type { IsoDate } from "./dates";
import { applyEdit, type Edit, type Shared } from "./edits";
import {
	formatDoneOf,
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

export type CookingWish =
	| {
			do: "start";
			recipe?: string | undefined;
			meal?: EntryId | undefined;
			servings?: number | undefined;
			/** Also when another dish is being cooked. */
			replace?: boolean | undefined;
	  }
	/** Step 0 is getting everything out. */
	| { do: "mark"; step: number; done: boolean }
	/**
	 * Without a name it is the timer of the one step that can be started; without minutes, as long as
	 * that step takes.
	 */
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
	const { recipe, steps, gettingOut } = view;
	const open = nowToDo(steps, now);
	const full = (one: StepNow) => describeStep(cooking, view, one);
	const later = steps.filter(({ state }) => state === "waits");
	const parts = [
		`${recipe.title}, ${formatServes(cooking.servings)}. ${formatDoneOf(steps)}.`,
		gettingOut ? describeStart(cooking, view) : "",
		describeTimers(cooking, now),
		whole
			? steps.map(full).join("\n\n")
			: gettingOut
				? `Can be started first: ${open.map(short).join("; ")}`
				: open.length > 0
					? ["Now, in any order:", ...open.map(full)].join("\n\n")
					: "Every step is done.",
		!whole && later.length > 0
			? ["Later:", ...later.map((one) => `- ${short(one)}. ${formatWaitsFor(one.waitsFor)}`)].join(
					"\n",
				)
			: "",
	];
	return { text: parts.filter(Boolean).join("\n\n") };
}

const short = ({ number, name }: StepNow) => `step ${number}, ${name}`;

function describeStart({ servings }: Cooking, { recipe, lines, skipped }: CookingView): string {
	const equipment = formatEquipment(recipe.steps);
	const all = lines.map((line) => {
		const amount = formatPlannedAmount(line, servings, recipe.servings);
		return [`- ${line.name} ${amount}`.trim(), line.note].filter(Boolean).join(", ");
	});
	return [
		"Not started yet: getting everything out.",
		...(equipment ? [`Have ready: ${equipment}`] : []),
		...all,
		...(skipped.length > 0 ? [`Left out: ${skipped.map(({ name }) => name).join(", ")}`] : []),
	].join("\n");
}

function describeStep({ servings }: Cooking, view: CookingView, now: StepNow): string {
	const { recipe } = view;
	const { step, number, state, timer } = now;
	const uses = stepLines(step, view).map((used) => {
		const what = [used.line.name, used.note].filter(Boolean).join(", ");
		return used.leftOut
			? `${what}: left out of this meal`
			: `${what}: ${formatStepAmount(used, servings, recipe.servings)}`;
	});
	const setup = formatStepSetup(step);
	const about = {
		done: "Done.",
		ready: "",
		going: `Going on, with the timer "${timer?.name}".`,
		waits: `${formatWaitsFor(now.waitsFor)}.`,
	}[state];
	return [
		`${formatStepOf(number, recipe.steps.length, step.preparation)}. ${step.text}`,
		...(step.until ? [`Until ${step.until}.`] : []),
		...(uses.length > 0 ? [`Uses ${uses.join("; ")}`] : []),
		...(setup ? [setup] : []),
		...(about ? [about] : []),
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

/** The step a timer is asked for by: "step 6", its timer's name, or the step's own. */
function stepCalled(name: string, { recipe, steps }: CookingView): StepNow | undefined {
	const [, number] = /^step (\d+)$/i.exec(name.trim()) ?? [];
	if (number) return steps[Number(number) - 1];
	const called = steps.filter(
		(one) => same(timerName(recipe.steps, one.number), name) || same(one.name, name),
	);
	// Two steps may share a timer: the one it is for now.
	return (
		called.find(({ state }) => state === "going") ??
		called.find(({ state }) => state === "ready") ??
		called.find(({ state }) => state === "waits") ??
		called[0]
	);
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
	if (wish.do === "finish")
		return said(`Finished: ${view?.recipe.title ?? cooking.recipe}. Its timers are gone.`, [
			{ do: "finishCooking", id },
		]);
	if (!view) return refused(`Nothing was changed. ${describeCooking(shared, at).text}`);
	/** Whoever does something with a step has got everything out. */
	const begin: Edit[] = view.gettingOut ? [{ do: "goToStep", id, step: 1 }] : [];

	switch (wish.do) {
		case "mark": {
			const after = (first: string, edits: Edit[]) =>
				said(`${first}\n\n${describeCooking(edits.reduce(applyEdit, shared), at).text}`, edits);
			if (wish.step === 0) {
				if (!wish.done) return refused("Nothing was changed: only a step can be opened again.");
				return after(begin.length > 0 ? "Everything is out." : "That was done already.", begin);
			}
			const one = view.steps[wish.step - 1];
			if (!one)
				return refused(`Nothing was changed: the recipe has ${view.steps.length} steps, from 1.`);
			if (wish.done && one.state === "waits")
				return refused(
					`Nothing was changed: ${short(one)}, can't be done yet. ${formatWaitsFor(one.waitsFor)}. Mark those first, if the person says they are done.`,
				);
			if (wish.done === (one.state === "done"))
				return after(`${wish.done ? "It was done already" : "It wasn't done"}: ${short(one)}.`, []);
			return after(`${wish.done ? "Done" : "Not done after all"}: ${short(one)}.`, [
				...begin,
				...markStep(cooking, view, one.number, wish.done),
			]);
		}
		case "setTimer": {
			let of = wish.name === undefined ? undefined : stepCalled(wish.name, view);
			if (wish.name === undefined) {
				// Asked with new minutes, one that runs may be meant as well.
				const timed = nowToDo(view.steps, now).filter(
					({ step, state }) => step.time && (state === "ready" || wish.minutes !== undefined),
				);
				if (timed.length !== 1)
					return refused(
						timed.length === 0
							? `No timer was set: no step that can be started has a time. Give a name and the minutes. ${describeTimers(cooking, now)}`
							: `No timer was set: say which one, ${timed.map(short).join(", or ")}.`,
					);
				of = timed[0];
			}
			const ofStep = of && timerName(view.recipe.steps, of.number);
			const name = ofStep ?? wish.name ?? "";
			const known = cooking.timers.find((timer) => same(timer.name, name));
			const minutes = wish.minutes ?? of?.step.time?.minutes;
			if (minutes === undefined)
				return refused(`No timer was set: say how many minutes "${name}" should have.`);
			if (known && wish.minutes === undefined && !isDone(known, now))
				return said(`Already running. ${describeTimers(cooking, now)}`);
			if (of && !known && of.state === "waits")
				return refused(
					`No timer was started: ${short(of)}, can't be done yet. ${formatWaitsFor(of.waitsFor)}. Mark those as done first, if the person says they are. ${describeTimers(cooking, now)}`,
				);
			if (of && !known && of.state === "done")
				return refused(
					`No timer was started: ${short(of)}, is done. If it isn't, mark it as not done first.`,
				);
			const called = known?.name ?? name.trim();
			const edits: Edit[] = [
				...(of ? begin : []),
				{
					do: "setTimer",
					id,
					timer: { name: called, ends: Math.round(endAfter(minutes, now)) },
				},
			];
			const changed = edits.reduce(applyEdit, shared).cooking ?? cooking;
			return said(
				`${known ? "Changed" : "Started"}: ${called}. ${describeTimers(changed, now)}`,
				edits,
			);
		}
		case "stopTimer": {
			const wanted =
				cooking.timers.find(({ name }) => same(name, wish.name)) ??
				stepCalled(wish.name, view)?.timer;
			if (!wanted)
				return said(`There is no timer called "${wish.name}". ${describeTimers(cooking, now)}`);
			const edit: Edit = { do: "clearTimer", id, name: wanted.name };
			const changed = applyEdit(shared, edit).cooking ?? cooking;
			return said(`Stopped: ${wanted.name}. ${describeTimers(changed, now)}`, [edit]);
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
