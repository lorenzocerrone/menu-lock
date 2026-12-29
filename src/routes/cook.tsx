import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import {
	type Cooking,
	type CookingView,
	isDone,
	isRinging,
	type StepLine,
	stepLines,
	timerName,
	waitsFor,
} from "../lib/cooking";
import {
	formatEquipment,
	formatLineChange,
	formatServes,
	formatStepAmount,
	formatStepNumber,
	formatStepOf,
	formatStepSetup,
} from "../lib/format";
import { useApp, useCookingView } from "../state/app";
import { setMuted, useSound } from "../state/sound";
import { buttonDanger, buttonPaper, buttonPrimary } from "../ui/styles";
import { TimerCard, TimerStart, TimerWaits } from "../ui/TimerCard";
import { toast } from "../ui/toast";
import { useNow } from "../ui/useNow";
import { useScreenOn } from "../ui/useScreenOn";

const SOUND = { on: "Sound on", off: "Sound off", blocked: "Tap for sound" } as const;

/** Ingredients with their amounts, for the servings being cooked. */
function Lines({
	lines,
	servings,
	recipeServings,
	big = false,
}: {
	lines: readonly StepLine[];
	servings: number;
	recipeServings: number;
	big?: boolean;
}) {
	return (
		<ul
			aria-label="Ingredients"
			className={big ? "text-lg wide:text-2xl" : "gap-8 wide:text-lg lg:columns-2"}
		>
			{lines.map((used, i) => {
				const { line, note, leftOut } = used;
				const change = leftOut ? "left out" : formatLineChange(line);
				return (
					<li
						key={i}
						className="flex break-inside-avoid items-baseline border-rule-soft border-b py-2 wide:py-2.5"
					>
						<span className="min-w-0">
							<span className={leftOut ? "text-faint line-through" : ""}>{line.name}</span>
							{note ? <span className="text-muted">, {note}</span> : null}
							{line.optional ? (
								<span className="font-mono text-muted text-xs"> (optional)</span>
							) : null}
							{change ? (
								<span className="block font-mono text-sienna text-xs">{change}</span>
							) : null}
						</span>
						{leftOut ? null : (
							<>
								<span className="mx-1.5 min-w-3 flex-1 -translate-y-1 border-rule border-b-2 border-dotted" />
								<span className="shrink-0 font-mono text-[0.9em]">
									{formatStepAmount(used, servings, recipeServings)}
								</span>
							</>
						)}
					</li>
				);
			})}
		</ul>
	);
}

/** Before the first step: everything to get out. */
function GetOut({ cooking, view }: { cooking: Cooking; view: CookingView }) {
	const { recipe, lines, skipped } = view;
	const equipment = formatEquipment(recipe.steps);
	const all: StepLine[] = [
		...lines.map((line) => ({ line, share: 1, ...(line.note ? { note: line.note } : {}) })),
		...skipped.map((line) => ({ line, share: 1, leftOut: true as const })),
	];
	return (
		<>
			<h2 className="font-bold text-2xl leading-tight wide:text-4xl">{recipe.title}</h2>
			{equipment ? (
				<p className="font-mono text-muted text-sm wide:text-base">Have ready: {equipment}</p>
			) : null}
			<div>
				<h3 className="font-bold text-xl">Get out</h3>
				<Lines lines={all} servings={cooking.servings} recipeServings={recipe.servings} />
			</div>
		</>
	);
}

function OneStep({ cooking, view }: { cooking: Cooking; view: CookingView }) {
	const { recipe, step: number } = view;
	const step = recipe.steps[number - 1];
	if (!step) return null;
	const next = recipe.steps[number];
	const setup = formatStepSetup(step);
	return (
		<>
			<div aria-live="polite" className="space-y-3 wide:space-y-4">
				<p className="font-bold font-mono text-sienna text-sm wide:text-lg">
					{formatStepOf(number, recipe.steps.length, step.preparation)}
				</p>
				<h2 className="font-bold text-[1.7rem] leading-tight wide:text-4xl lg:text-5xl lg:leading-[1.12]">
					{step.text}
				</h2>
				{step.until ? (
					<p className="text-muted text-xl wide:text-2xl">Until {step.until}.</p>
				) : null}
				{setup ? <p className="font-mono text-muted text-sm wide:text-base">{setup}</p> : null}
			</div>
			<Lines
				lines={stepLines(step, view)}
				servings={cooking.servings}
				recipeServings={recipe.servings}
				big
			/>
			{next ? (
				<p className="mt-auto text-muted wide:text-lg">
					<span className="font-mono text-sm">Next: </span>
					{next.text}
				</p>
			) : null}
		</>
	);
}

/** Every step, to jump to one, and the way to stop. */
function AllSteps({
	view,
	onPick,
	onStop,
}: {
	view: CookingView;
	onPick: (step: number) => void;
	onStop: () => void;
}) {
	return (
		<>
			<h2 className="font-bold text-2xl">{view.recipe.title}</h2>
			<ol>
				{view.recipe.steps.map(({ text }, i) => {
					const [done, current] = [i + 1 < view.step, i + 1 === view.step];
					return (
						<li key={i} className="border-rule-soft border-b">
							<button
								type="button"
								aria-current={current ? "step" : undefined}
								onClick={() => onPick(i + 1)}
								className={`flex min-h-12 w-full items-baseline gap-3 py-3 text-left wide:text-lg ${current ? "font-bold" : ""} ${done ? "text-faint" : ""}`}
							>
								<span className="font-bold font-mono text-sienna">{formatStepNumber(i)}</span>
								<span className={done ? "line-through" : ""}>{text}</span>
							</button>
						</li>
					);
				})}
			</ol>
			<div className="flex flex-wrap gap-3">
				<button type="button" onClick={() => onPick(0)} className={buttonPaper}>
					What to get out
				</button>
				<button type="button" onClick={onStop} className={buttonDanger}>
					Stop cooking
				</button>
			</div>
		</>
	);
}

function CookingScreen({ cooking, view }: { cooking: Cooking; view: CookingView }) {
	const { goToStep, finishCooking, resumeCooking } = useApp((s) => s);
	const navigate = useNavigate();
	const router = useRouter();
	const [listing, setListing] = useState(false);
	const { recipe, step: number } = view;
	const { timers } = cooking;
	const now = useNow(timers.length > 0);
	const sound = useSound(isRinging(timers, now));
	useScreenOn(true);

	const last = recipe.steps.length;
	const step = recipe.steps[number - 1];
	const name = step ? timerName(recipe.steps, number) : "";
	const done = timers.filter((timer) => isDone(timer, now));
	const going = timers.filter((timer) => !isDone(timer, now));
	const running = going.some((timer) => timer.name === name);
	const waits = waitsFor(recipe.steps, number, timers, now);
	const go = (to: number) => {
		setListing(false);
		goToStep(to);
	};
	const end = (message: string) => {
		finishCooking();
		navigate({ to: "/", replace: true });
		toast(message, { label: "Undo", run: () => resumeCooking(cooking) });
	};

	return (
		<div className="flex flex-1 flex-col gap-3 pt-1">
			<div className="flex items-center justify-between gap-3">
				<button
					type="button"
					onClick={() =>
						router.history.canGoBack() ? router.history.back() : navigate({ to: "/" })
					}
					className={buttonPaper}
				>
					‹ Close
				</button>
				<p className="min-w-0 flex-1 truncate text-right font-mono text-muted text-xs wide:text-base">
					{number > 0 ? <span className="hidden wide:inline">{recipe.title} · </span> : null}
					{formatServes(cooking.servings)}
				</p>
				<button type="button" onClick={() => setMuted(sound === "on")} className={buttonPaper}>
					{SOUND[sound]}
				</button>
			</div>

			<button
				type="button"
				aria-expanded={listing}
				aria-label={listing ? "Close the list of steps" : "See all steps"}
				onClick={() => setListing(!listing)}
				className="flex min-h-11 items-center gap-1"
			>
				{recipe.steps.map((_, i) => (
					<span
						key={i}
						className={`h-1.5 flex-1 rounded-sm ${i < number ? "bg-sienna" : "bg-rule-mid"}`}
					/>
				))}
			</button>

			{/* On a phone a timer that is done comes first, above the step; on a wider screen, beside it. */}
			<div className="flex flex-1 flex-col gap-4 wide:grid wide:grid-cols-[1.8fr_1fr] wide:grid-rows-[auto_1fr] wide:gap-x-6 wide:gap-y-3 wide:pb-6">
				{done.length > 0 ? (
					<ul aria-label="Timers that are done" className="space-y-3 wide:col-start-2">
						{done.map((timer) => (
							<TimerCard key={timer.name} timer={timer} now={now} />
						))}
					</ul>
				) : null}
				<article className="relative flex flex-1 flex-col gap-4 border border-rule-soft bg-inset px-5 pt-7 pb-5 shadow-lift wide:col-start-1 wide:row-span-2 wide:row-start-1 wide:gap-5 wide:px-8 wide:pt-9">
					<span className="tape -top-2 left-1/2 -translate-x-1/2 -rotate-2" />
					{listing ? (
						<AllSteps view={view} onPick={go} onStop={() => end("Stopped cooking")} />
					) : number === 0 ? (
						<GetOut cooking={cooking} view={view} />
					) : (
						<OneStep cooking={cooking} view={view} />
					)}
				</article>

				<div
					className={`flex flex-col gap-3 wide:col-start-2 ${done.length > 0 ? "wide:row-start-2" : "wide:row-span-2 wide:row-start-1"}`}
				>
					{step?.time && !running && !listing && waits.length > 0 ? (
						<TimerWaits timers={waits} />
					) : step?.time && !running && !listing ? (
						<TimerStart
							// The minutes asked for are this step's.
							key={`${cooking.id}.${number}`}
							name={name}
							minutes={step.time.minutes}
						/>
					) : null}
					{going.length > 0 ? (
						<ul aria-label="Timers" className="space-y-3">
							{going.map((timer) => (
								<TimerCard key={timer.name} timer={timer} now={now} />
							))}
						</ul>
					) : null}
					<div
						data-fixed
						className="sticky bottom-0 mt-auto flex gap-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] wide:bottom-6 wide:pb-0"
					>
						{number > 0 ? (
							<button
								type="button"
								onClick={() => go(number - 1)}
								className={`${buttonPaper} min-h-16 flex-1 text-base! shadow-lift`}
							>
								Back
							</button>
						) : null}
						<button
							type="button"
							onClick={() => (number < last ? go(number + 1) : end("Enjoy your meal"))}
							className={`${buttonPrimary} min-h-16 flex-[2] text-lg! shadow-lift`}
						>
							{number === 0 ? "Start cooking" : number < last ? "Next" : "Done"}
						</button>
					</div>
				</div>
			</div>
		</div>
	);
}

/** The dish the household is cooking, on the tablet in the kitchen: one step fills the screen. */
export function CookPage() {
	const cooking = useApp((s) => s.cooking);
	const view = useCookingView();
	const finishCooking = useApp((s) => s.finishCooking);
	if (cooking && view) return <CookingScreen cooking={cooking} view={view} />;
	return (
		<div className="pt-3">
			<h2 className="font-bold text-2xl">
				{cooking ? "This app doesn’t have the recipe" : "Nothing is being cooked"}
			</h2>
			<p className="mt-2 mb-4 text-muted">
				{cooking
					? "It may be newer than this app. Open the app again when there is a connection."
					: "Open a recipe and tap Cook."}
			</p>
			<div className="flex gap-3">
				<Link to="/" className={buttonPaper}>
					‹ Plan
				</Link>
				{cooking ? (
					<button type="button" onClick={finishCooking} className={buttonDanger}>
						Stop cooking
					</button>
				) : null}
			</div>
		</div>
	);
}
