import { isDone, type StepNow } from "../lib/cooking";
import { formatDoneOf, formatStepState } from "../lib/format";
import { type Lane, treeOf } from "../lib/steps";

/** How a step looks in either tree: what can be done now stands out, what waits is dashed. */
function look({ state, timer }: StepNow, now: number): string {
	if (timer && isDone(timer, now)) return "border-2 border-sienna bg-sienna text-on-sienna";
	if (state === "ready" || state === "going") return "border-2 border-sienna bg-inset text-ink";
	if (state === "waits") return "border border-rule border-dashed text-muted";
	return "border border-transparent text-muted";
}

const line = "mx-auto w-0.5 shrink-0 bg-rule";

/** Where lanes come together, or part. */
function Bar({ lanes }: { lanes: number }) {
	return (
		<div
			aria-hidden
			className="h-0.5 bg-rule"
			style={{ marginInline: `calc(${50 / lanes}% - ${lanes > 1 ? 4 : 0}px)` }}
		/>
	);
}

/** The whole dish beside the step that is open: tap one to see it. */
export function StepMap({
	steps,
	now,
	shown,
	onPick,
}: {
	steps: readonly StepNow[];
	now: number;
	shown: number | undefined;
	onPick: (number: number) => void;
}) {
	const card = (number: number) => {
		const one = steps[number - 1];
		if (!one) return null;
		return (
			<button
				type="button"
				aria-pressed={number === shown}
				onClick={() => onPick(number)}
				className={`flex min-h-14 w-full flex-col justify-center gap-0.5 rounded-card px-2.5 py-1.5 text-left leading-tight ${look(one, now)} ${number === shown ? "outline-3 outline-ink outline-offset-2" : ""}`}
			>
				<span className={one.state === "done" ? "line-through" : ""}>{one.name}</span>
				<span className="font-mono text-xs">{formatStepState(one, now)}</span>
			</button>
		);
	};
	const stages = treeOf(steps.map(({ step }) => step));
	return (
		<nav aria-label="All steps">
			{stages.map((lanes, i) => {
				const last = i === stages.length - 1;
				return (
					<div key={i}>
						{i > 0 && lanes.length > 1 ? <Bar lanes={lanes.length} /> : null}
						<div className="flex gap-3">
							{lanes.map((lane) => (
								<div
									key={lane.preparation ?? ""}
									className={`flex min-w-0 flex-1 flex-col ${lane.preparation ? "" : "mx-auto max-w-80"}`}
								>
									{i > 0 ? <div aria-hidden className={`${line} h-2.5`} /> : null}
									{lane.preparation ? (
										<h3 className="mb-1.5 font-bold">{lane.preparation}</h3>
									) : null}
									<ol className="contents">
										{lane.steps.map((number, k) => (
											<li key={number}>
												{k > 0 ? <div aria-hidden className={`${line} h-2`} /> : null}
												{card(number)}
											</li>
										))}
									</ol>
									{last ? null : <div aria-hidden className={`${line} min-h-2 flex-1`} />}
								</div>
							))}
						</div>
						{!last && lanes.length > 1 ? <Bar lanes={lanes.length} /> : null}
					</div>
				);
			})}
		</nav>
	);
}

const [CELL, ROW, BOX] = [45, 40, 32];

/** The same on a phone: only the numbers, from left to right. Nothing to tap: the cards are below. */
export function MiniTree({ steps }: { steps: readonly StepNow[] }) {
	const stages = treeOf(steps.map(({ step }) => step));
	// One after the other: there is nothing to see in it.
	if (stages.every((lanes) => lanes.length === 1)) return null;
	const long = (lanes: Lane[]) => Math.max(...lanes.map((lane) => lane.steps.length));
	const rows = Math.max(...stages.map((lanes) => lanes.length));
	const columns = stages.reduce((sum, lanes) => sum + long(lanes), 0);
	const [width, height] = [columns * CELL - (CELL - BOX), rows * ROW - (ROW - BOX)];
	const middle = height / 2;
	let column = 0;
	const drawn = stages.map((lanes, i) => {
		const [from, to] = [column * CELL, (column + long(lanes)) * CELL - (CELL - BOX) / 2];
		column += long(lanes);
		const top = (height - (lanes.length * ROW - (ROW - BOX))) / 2 + BOX / 2;
		const bottom = top + (lanes.length - 1) * ROW;
		const start = i === 0 ? from + BOX / 2 : from - (CELL - BOX) / 2;
		const end = i === stages.length - 1 ? to - BOX / 2 : to;
		return (
			<g key={i}>
				<path
					className="stroke-rule"
					strokeWidth={2}
					d={[
						...lanes.map((_, r) => `M${start} ${top + r * ROW}H${end}`),
						...(i === 0 ? [] : [`M${start} ${Math.min(top, middle)}V${Math.max(bottom, middle)}`]),
						...(i === stages.length - 1
							? []
							: [`M${end} ${Math.min(top, middle)}V${Math.max(bottom, middle)}`]),
					].join("")}
				/>
				{lanes.flatMap((lane, r) =>
					lane.steps.map((number, k) => (
						<Box
							key={number}
							one={steps[number - 1]}
							x={from + k * CELL}
							y={top + r * ROW - BOX / 2}
						/>
					)),
				)}
			</g>
		);
	});
	return (
		<svg
			role="img"
			aria-label={formatDoneOf(steps)}
			viewBox={`-1 -1 ${width + 2} ${height + 2}`}
			className="w-full shrink-0"
			style={{ maxWidth: width + 2 }}
			fill="none"
		>
			{drawn}
		</svg>
	);
}

function Box({ one, x, y }: { one: StepNow | undefined; x: number; y: number }) {
	if (!one) return null;
	const { state, number } = one;
	const full = state === "going";
	const box = {
		done: "fill-paper",
		waits: "fill-paper stroke-rule",
		ready: "fill-inset stroke-sienna stroke-2",
		going: "fill-sienna stroke-sienna stroke-2",
	}[state];
	return (
		<g>
			<rect
				x={x}
				y={y}
				width={BOX}
				height={BOX}
				rx={6}
				className={box}
				strokeDasharray={state === "waits" ? "3 3" : undefined}
			/>
			<text
				x={x + BOX / 2}
				y={y + BOX / 2 + 5}
				textAnchor="middle"
				className={`font-bold font-mono text-sm ${full ? "fill-on-sienna" : state === "ready" ? "fill-sienna" : "fill-muted"} ${state === "done" ? "line-through" : ""}`}
			>
				{number}
			</text>
		</g>
	);
}
