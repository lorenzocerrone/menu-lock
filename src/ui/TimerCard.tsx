import { useState } from "react";
import { isDone, type Timer } from "../lib/cooking";
import { formatClock, formatStartTimer, formatWaitsFor } from "../lib/format";
import { useApp } from "../state/app";

const button =
	"min-h-12 rounded-card border font-bold font-mono text-base wide:min-h-13 wide:text-lg";
const paper = `${button} border-rule bg-inset text-ink`;
const onSienna = `${button} border-on-sienna/50 text-on-sienna`;

/** A timer that runs, or is done: a minute more or less with one tap, and a way to be rid of it. */
export function TimerCard({ timer, now }: { timer: Timer; now: number }) {
	const moveTimer = useApp((s) => s.moveTimer);
	const clearTimer = useApp((s) => s.clearTimer);
	const { name, ends } = timer;
	const done = isDone(timer, now);
	const look = done ? onSienna : paper;
	return (
		<li
			className={`rounded-card border border-rule-soft px-4 pt-2 pb-3 shadow-card ${done ? "bg-sienna text-on-sienna" : "bg-inset"}`}
		>
			<div className="flex items-center justify-between gap-3">
				<span className="min-w-0 font-medium text-lg leading-tight">
					{name}
					{done ? <span role="alert"> is done</span> : null}
				</span>
				<span role="timer" className="font-bold font-mono text-3xl wide:text-4xl">
					{formatClock(ends - now)}
				</span>
			</div>
			<div className="mt-2 flex gap-2">
				{done ? null : (
					<button
						type="button"
						aria-label={`${name}: one minute less`}
						onClick={() => moveTimer(timer, -1, Date.now())}
						className={`${look} flex-1`}
					>
						−1
					</button>
				)}
				<button
					type="button"
					aria-label={`${name}: one minute more`}
					onClick={() => moveTimer(timer, 1, Date.now())}
					className={`${look} flex-1`}
				>
					+1
				</button>
				<button
					type="button"
					aria-label={`${name}: stop the timer`}
					onClick={() => clearTimer(name)}
					className={`${look} flex-[1.4]`}
				>
					Stop
				</button>
			</div>
		</li>
	);
}

/** The timer of a step, before it runs. It never starts by itself. */
export function TimerStart({ name, minutes }: { name: string; minutes: number }) {
	const startTimer = useApp((s) => s.startTimer);
	const [wanted, setWanted] = useState(minutes);
	return (
		<section
			aria-label="Timer"
			className="rounded-card border border-rule-soft bg-inset px-4 pt-2 pb-3 shadow-card"
		>
			<p className="text-muted">{name}, not started</p>
			<div className="mt-2 flex gap-2">
				<button
					type="button"
					aria-label="One minute less"
					disabled={wanted <= 1}
					onClick={() => setWanted(Math.max(1, wanted - 1))}
					className={`${paper} w-14 disabled:opacity-40`}
				>
					−1
				</button>
				<button
					type="button"
					onClick={() => startTimer(name, wanted, Date.now())}
					className={`${paper} flex-1`}
				>
					{formatStartTimer(wanted)}
				</button>
				<button
					type="button"
					aria-label="One minute more"
					onClick={() => setWanted(wanted + 1)}
					className={`${paper} w-14`}
				>
					+1
				</button>
			</div>
		</section>
	);
}

/** In its place while a step it needs is still going. */
export function TimerWaits({ timers }: { timers: readonly Timer[] }) {
	return (
		<section
			aria-label="Timer"
			className="rounded-card border border-rule-soft bg-inset px-4 py-3 shadow-card"
		>
			<p className="font-medium text-lg leading-tight">{formatWaitsFor(timers)}</p>
			<p className="mt-1 text-muted">Ready early? Stop its timer.</p>
		</section>
	);
}
