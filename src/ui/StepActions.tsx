import { useState } from "react";
import { isDone, type StepNow, type Timer } from "../lib/cooking";
import { formatClock, formatStartTimer, formatWaitsFor } from "../lib/format";
import { useApp } from "../state/app";

const base = "min-h-12 rounded-card border font-bold font-mono text-base wide:min-h-13";
const paper = `${base} border-rule bg-inset text-ink disabled:opacity-40`;
const sienna = `${base} border-sienna bg-sienna text-on-sienna`;

/** The time left on a timer; "+0:40" once it is done. */
export function StepClock({ timer, now, big }: { timer: Timer; now: number; big?: boolean }) {
	return (
		<span
			role="timer"
			aria-label={isDone(timer, now) ? `${timer.name} is done` : `${timer.name}, time left`}
			className={`block font-bold font-mono leading-none ${big ? "text-6xl" : "text-3xl"}`}
		>
			{formatClock(timer.ends - now)}
		</span>
	);
}

/** Before its timer runs, which it never does by itself: a minute more or less, and start. */
function Start({ name, minutes }: { name: string; minutes: number }) {
	const startTimer = useApp((s) => s.startTimer);
	const [wanted, setWanted] = useState(minutes);
	return (
		<div className="flex gap-2">
			<button
				type="button"
				aria-label={`${name}: one minute less`}
				disabled={wanted <= 1}
				onClick={() => setWanted(Math.max(1, wanted - 1))}
				className={`${paper} w-14`}
			>
				−1
			</button>
			<button
				type="button"
				aria-label={`${name}: ${formatStartTimer(wanted)}`}
				onClick={() => startTimer(name, wanted, Date.now())}
				className={`${sienna} flex-1`}
			>
				{formatStartTimer(wanted)}
			</button>
			<button
				type="button"
				aria-label={`${name}: one minute more`}
				onClick={() => setWanted(wanted + 1)}
				className={`${paper} w-14`}
			>
				+1
			</button>
		</div>
	);
}

function Running({ timer, now }: { timer: Timer; now: number }) {
	const { moveTimer, clearTimer } = useApp((s) => s);
	const { name } = timer;
	return (
		<div className="flex gap-2">
			{isDone(timer, now) ? null : (
				<button
					type="button"
					aria-label={`${name}: one minute less`}
					onClick={() => moveTimer(timer, -1, Date.now())}
					className={`${paper} flex-1`}
				>
					−1
				</button>
			)}
			<button
				type="button"
				aria-label={`${name}: one minute more`}
				onClick={() => moveTimer(timer, 1, Date.now())}
				className={`${paper} flex-1`}
			>
				+1
			</button>
			<button
				type="button"
				aria-label={`${name}: stop the timer`}
				onClick={() => clearTimer(name)}
				className={`${paper} flex-[1.6]`}
			>
				Stop timer
			</button>
		</div>
	);
}

/** What can be done with a step, whatever state it is in. `timerName`: what its timer is called. */
export function StepActions({
	one,
	timerName,
	now,
	onMark,
}: {
	one: StepNow;
	timerName: string;
	now: number;
	onMark: (one: StepNow, done: boolean) => void;
}) {
	const { state, step, name, timer } = one;
	if (state === "waits")
		return <p className="font-mono text-muted">{formatWaitsFor(one.waitsFor)}</p>;
	if (state === "done")
		return (
			<button
				type="button"
				aria-label={`${name}: not done yet`}
				onClick={() => onMark(one, false)}
				className={paper}
			>
				Not done yet
			</button>
		);
	const time = timer ? (
		<Running timer={timer} now={now} />
	) : step.time ? (
		<Start name={timerName} minutes={step.time.minutes} />
	) : null;
	return (
		<div className="space-y-2">
			{time}
			<button
				type="button"
				aria-label={`${name}: done`}
				onClick={() => onMark(one, true)}
				className={`${time ? paper : sienna} w-full`}
			>
				Done
			</button>
		</div>
	);
}
