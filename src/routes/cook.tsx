import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import {
	type Cooking,
	type CookingView,
	isDone,
	isRinging,
	nowToDo,
	type StepLine,
	type StepNow,
	stepLines,
	timerName,
} from "../lib/cooking";
import {
	formatDoneOf,
	formatEquipment,
	formatLineChange,
	formatServes,
	formatStepAmount,
	formatStepCard,
	formatStepOf,
	formatStepSetup,
	formatStepState,
} from "../lib/format";
import { toolsOf } from "../lib/steps";
import { useApp, useCookingView } from "../state/app";
import { setMuted, useSound } from "../state/sound";
import { FoodArt, RecipeArt, ToolArt } from "../ui/Art";
import { StepActions, StepClock } from "../ui/StepActions";
import { StepScene } from "../ui/StepScene";
import { MiniTree, StepMap } from "../ui/StepTree";
import { buttonDanger, buttonPaper, buttonPrimary } from "../ui/styles";
import { TimerCard } from "../ui/TimerCard";
import { toast } from "../ui/toast";
import { useNow } from "../ui/useNow";
import { useScreenOn } from "../ui/useScreenOn";
import { useWide } from "../ui/useWide";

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
						className="flex break-inside-avoid items-center border-rule-soft border-b py-1.5 wide:py-2"
					>
						<FoodArt
							name={("instead" in line && line.instead?.key) || line.key}
							className={`mr-3 ${big ? "size-10 wide:size-12" : "size-9"} ${leftOut ? "opacity-35 grayscale" : ""}`}
						/>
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
								<span className="mx-1.5 min-w-3 flex-1 translate-y-[0.35em] border-rule border-b-2 border-dotted" />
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
			<RecipeArt
				recipe={recipe}
				className="-mt-2 block aspect-[2/1] w-full rounded-card wide:aspect-[3/1]"
			/>
			<h2 className="text-balance font-bold text-3xl leading-tight tracking-tight wide:text-4xl">
				{recipe.title}
			</h2>
			{equipment ? (
				<div className="rounded-card bg-wash px-4 pt-1 pb-3">
					<div className="flex flex-wrap items-end gap-3">
						{[...toolsOf(recipe.steps).keys()].map((tool) => (
							<ToolArt key={tool} tool={tool} className="size-14 wide:size-18" />
						))}
					</div>
					<p className="mt-2 font-mono text-muted text-sm wide:text-base">
						Have ready: {equipment}
					</p>
				</div>
			) : null}
			<div>
				<h3 className="font-bold text-xl">Get out</h3>
				<Lines lines={all} servings={cooking.servings} recipeServings={recipe.servings} />
			</div>
		</>
	);
}

/** What every way of showing a step needs. */
type Shown = {
	cooking: Cooking;
	view: CookingView;
	now: number;
	onMark: (one: StepNow, done: boolean) => void;
};

/** The picture of a step, on a round of paper of its own: it steams while the step can be done. */
function Scene({ one, className }: { one: StepNow; className: string }) {
	const now = one.state === "ready" || one.state === "going";
	return (
		<span className={`flex shrink-0 items-center justify-center rounded-full bg-wash ${className}`}>
			<StepScene step={one.step} steam={now} className="size-[74%]" />
		</span>
	);
}

/** One step, as large as the screen allows. */
function BigStep({ one, cooking, view, now, onMark }: Shown & { one: StepNow }) {
	const { recipe } = view;
	const { step, number, timer } = one;
	const setup = formatStepSetup(step);
	return (
		<>
			<div aria-live="polite" className="space-y-3 wide:space-y-4">
				<Scene
					one={one}
					className="float-right -mt-2 mb-1 ml-4 size-28 [shape-outside:circle()] wide:-mt-3 wide:ml-6 wide:size-44"
				/>
				<p className="font-bold font-mono text-sienna text-sm wide:text-lg">
					{formatStepOf(number, recipe.steps.length, step.preparation)}
				</p>
				<h2 className="font-bold text-[1.9rem] leading-tight wide:text-[2.6rem] wide:leading-[1.14]">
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
			<div className="mt-auto space-y-4">
				{timer ? <StepClock timer={timer} now={now} big /> : null}
				<StepActions
					// The minutes asked for are this step's.
					key={`${cooking.id}.${number}`}
					one={one}
					timerName={timerName(recipe.steps, number)}
					now={now}
					onMark={onMark}
				/>
			</div>
		</>
	);
}

/** One that can be done now, on a phone: everything it needs is on it. */
function StepCard({
	one,
	cooking,
	view,
	now,
	onMark,
	onOpen,
}: Shown & { one: StepNow; onOpen: () => void }) {
	const { recipe } = view;
	const { step, number, timer } = one;
	const over = timer && isDone(timer, now);
	const lines = stepLines(step, view);
	return (
		<li
			className={`space-y-2.5 rounded-card border-2 border-sienna px-4 py-3.5 shadow-lift ${over ? "bg-sienna text-on-sienna" : "bg-inset"}`}
		>
			<div className="flex items-end justify-between gap-3">
				<p className={`font-mono text-sm ${over ? "" : "text-muted"}`}>
					{formatStepCard(number, step)}
				</p>
				{timer ? <StepClock timer={timer} now={now} /> : null}
			</div>
			<button
				type="button"
				onClick={onOpen}
				className="flex w-full items-center justify-between gap-3 text-left font-bold text-[1.4rem] leading-tight"
			>
				<span className="min-w-0">{step.text}</span>
				<Scene one={one} className="size-22" />
			</button>
			{timer || lines.length === 0 ? null : (
				<Lines lines={lines} servings={cooking.servings} recipeServings={recipe.servings} />
			)}
			<StepActions
				one={one}
				timerName={timerName(recipe.steps, number)}
				now={now}
				onMark={onMark}
			/>
		</li>
	);
}

/** Steps for which it is too early, or that are done: tap one to read it. */
function MoreSteps({
	title,
	steps,
	now,
	onOpen,
}: {
	title: string;
	steps: readonly StepNow[];
	now: number;
	onOpen: (number: number) => void;
}) {
	if (steps.length === 0) return null;
	return (
		<section className="space-y-2">
			<h3 className="font-bold text-lg">{title}</h3>
			<ul className="space-y-2">
				{steps.map((one) => {
					const done = one.state === "done";
					return (
						<li key={one.number}>
							<button
								type="button"
								onClick={() => onOpen(one.number)}
								className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-card px-3.5 text-left text-muted ${done ? "" : "border border-rule border-dashed"}`}
							>
								<StepScene
									step={one.step}
									className={`-my-0.5 size-10 ${done ? "opacity-35 grayscale" : ""}`}
								/>
								<span className={`min-w-0 flex-1 ${done ? "line-through" : ""}`}>{one.name}</span>
								<span className="shrink-0 font-mono text-sm">{formatStepState(one, now)}</span>
							</button>
						</li>
					);
				})}
			</ul>
		</section>
	);
}

/** Three of them fit side by side on a small phone. */
const headButton = "whitespace-nowrap px-2.5! text-xs! wide:px-4! wide:text-sm!";
const sheet =
	"relative flex flex-col gap-4 rounded-card border border-rule-soft bg-inset px-5 pt-7 pb-5 shadow-lift wide:gap-5 wide:px-8 wide:pt-9 wide:pb-7";

function CookingScreen({ cooking, view }: { cooking: Cooking; view: CookingView }) {
	const { goToStep, markStep, finishCooking, resumeCooking } = useApp((s) => s);
	const navigate = useNavigate();
	const router = useRouter();
	const wide = useWide();
	/** The step someone wants to see on this screen. Without one, what is to be done now. */
	const [picked, setPicked] = useState<number | null>(null);
	const [gettingOut, setGettingOut] = useState(false);
	const { recipe, steps } = view;
	const now = useNow(cooking.timers.length > 0);
	const sound = useSound(isRinging(cooking.timers, now));
	useScreenOn(true);

	const open = nowToDo(steps, now);
	const allDone = steps.every(({ state }) => state === "done");
	const start = view.gettingOut;
	const one = picked === null ? undefined : steps[picked - 1];
	const end = (message: string) => {
		finishCooking();
		navigate({ to: "/", replace: true });
		toast(message, { label: "Undo", run: () => resumeCooking(cooking) });
	};
	const mark = ({ number }: StepNow, done: boolean) => {
		if (done && steps.every((other) => other.state === "done" || other.number === number))
			return end("Enjoy your meal");
		markStep(number, done);
		setPicked(done ? null : number);
		scrollTo({ top: 0 });
	};
	const shown: Shown = { cooking, view, now, onMark: mark };
	const pick = (number: number | null) => {
		setPicked(number);
		setGettingOut(false);
		if (!wide) scrollTo({ top: 0 });
	};
	const others =
		view.timers.length > 0 ? (
			<ul aria-label="Timers" className="space-y-3">
				{view.timers.map((timer) => (
					<TimerCard key={timer.name} timer={timer} now={now} />
				))}
			</ul>
		) : null;
	const getOut = (
		<button type="button" onClick={() => setGettingOut(true)} className={buttonPaper}>
			What to get out
		</button>
	);
	const finished = (
		<>
			<RecipeArt recipe={recipe} className="block aspect-[2/1] w-full rounded-card" />
			<h2 className="font-bold text-3xl tracking-tight wide:text-4xl">Every step is done</h2>
			<button
				type="button"
				onClick={() => end("Enjoy your meal")}
				className={`${buttonPrimary} min-h-14 text-lg!`}
			>
				Finish
			</button>
		</>
	);

	return (
		<div className="flex flex-1 flex-col gap-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
			<div className="flex items-center justify-between gap-2 wide:gap-3">
				<button
					type="button"
					onClick={() =>
						router.history.canGoBack() ? router.history.back() : navigate({ to: "/" })
					}
					className={`${buttonPaper} ${headButton}`}
				>
					‹ Close
				</button>
				<p className="hidden min-w-0 flex-1 truncate font-mono text-muted wide:block">
					{recipe.title} · {formatServes(cooking.servings)}
				</p>
				<button
					type="button"
					onClick={() => setMuted(sound === "on")}
					className={`${buttonPaper} ${headButton}`}
				>
					{SOUND[sound]}
				</button>
				<button
					type="button"
					onClick={() => end("Stopped cooking")}
					className={`${buttonDanger} ${headButton}`}
				>
					Stop cooking
				</button>
			</div>

			{start || gettingOut ? (
				<article className={`${sheet} mx-auto w-full max-w-4xl`}>
					<span className="tape -top-2 left-1/2 -translate-x-1/2 -rotate-2" />
					<GetOut cooking={cooking} view={view} />
					<button
						type="button"
						onClick={() => (start ? goToStep(1) : setGettingOut(false))}
						className={`${buttonPrimary} min-h-16 text-lg!`}
					>
						{start ? "Start cooking" : "Back to the steps"}
					</button>
				</article>
			) : wide ? (
				<div className="grid flex-1 grid-cols-[5fr_7fr] items-start gap-7">
					<div className="space-y-5">
						{others}
						<StepMap steps={steps} now={now} shown={(one ?? open[0])?.number} onPick={pick} />
						{getOut}
					</div>
					<article className={`${sheet} sticky top-4 min-h-[min(44rem,calc(100dvh-7rem))]`}>
						<span className="tape -top-2 left-1/2 -translate-x-1/2 -rotate-2" />
						{one || open[0] ? <BigStep one={(one ?? open[0]) as StepNow} {...shown} /> : finished}
					</article>
				</div>
			) : one ? (
				<>
					<button type="button" onClick={() => pick(null)} className={`${buttonPaper} self-start`}>
						‹ All steps
					</button>
					<article className={`${sheet} flex-1`}>
						<BigStep one={one} {...shown} />
					</article>
				</>
			) : (
				<>
					<p className="truncate font-mono text-muted text-sm">
						{recipe.title} · {formatDoneOf(steps)}
					</p>
					<MiniTree steps={steps} />
					{others}
					{allDone ? finished : null}
					<ul aria-label="Now" className="space-y-3">
						{open.map((one) => (
							<StepCard key={one.number} one={one} {...shown} onOpen={() => pick(one.number)} />
						))}
					</ul>
					<MoreSteps
						title="Later"
						steps={steps.filter(({ state }) => state === "waits")}
						now={now}
						onOpen={pick}
					/>
					<MoreSteps
						title="Done"
						steps={steps.filter(({ state }) => state === "done")}
						now={now}
						onOpen={pick}
					/>
					{getOut}
				</>
			)}
		</div>
	);
}

/**
 * The dish the household is cooking. On a phone, a card for each step that can be done now; on a
 * wider screen the tree of all steps, with one of them large beside it.
 */
export function CookPage() {
	const cooking = useApp((s) => s.cooking);
	const view = useCookingView();
	const finishCooking = useApp((s) => s.finishCooking);
	if (cooking && view) return <CookingScreen cooking={cooking} view={view} />;
	return (
		<div className="pt-3">
			<ToolArt tool="pot" className="-mt-6 mb-2 size-28" />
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
