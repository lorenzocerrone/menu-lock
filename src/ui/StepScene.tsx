import { type Scene, type SceneTool, sceneOf } from "../lib/scene";
import type { Step } from "../lib/steps";
import { FoodArt, ToolArt } from "./Art";

/** How far down food reaches in each tool, of 100: behind the rim of a pot, on top of a board. */
const FLOOR: Partial<Record<SceneTool, number>> = {
	pot: 62,
	saucepan: 64,
	pan: 74,
	griddle: 76,
	bowl: 62,
	mixer: 66,
	baking_dish: 74,
	cake_tin: 70,
	baking_tray: 82,
	board: 85,
	grater: 88,
	plate: 84,
};
/** Where up to three lie, from the left, and how high. Beside a knife or a grater there is less room. */
const PLACES = {
	wide: [
		[[30, 0]],
		[
			[10, 0],
			[48, 0],
		],
		[
			[4, 2],
			[30, -10],
			[56, 2],
		],
	],
	left: [
		[[12, 0]],
		[
			[0, 0],
			[28, 0],
		],
		[
			[-2, 0],
			[15, -16],
			[32, 0],
		],
	],
	grater: [
		[[2, 0]],
		[
			[-4, 0],
			[14, -22],
		],
		[
			[-4, 0],
			[14, -22],
			[-6, -34],
		],
	],
} as const;

/** The picture of a step: its tool, with what goes into it. Decoration: the step says it all. */
export function StepScene({
	step,
	className = "size-24",
	steam = false,
}: {
	step: Step;
	className?: string;
	/** It is being done now: what is hot steams. */
	steam?: boolean;
}) {
	const { tool, foods, hot }: Scene = sceneOf(step);
	const floor = FLOOR[tool];
	const shown = floor === undefined ? [] : foods;
	const room =
		tool === "board" || tool === "mixer" ? "left" : tool === "grater" ? "grater" : "wide";
	const places = PLACES[room][shown.length - 1] ?? [];
	return (
		<span aria-hidden="true" className={`relative block shrink-0 ${className}`}>
			{steam && hot ? (
				<svg
					aria-hidden="true"
					viewBox="0 0 96 96"
					className="steam absolute inset-0 size-full text-muted"
				>
					<path d="M28 22c-5-6 5-8 0-16" />
					<path d="M46 16c-5-6 5-8 0-16" />
					<path d="M64 22c-5-6 5-8 0-16" />
				</svg>
			) : null}
			{shown.map((key, i) => {
				const [left, up] = places[i] ?? [0, 0];
				return (
					<span
						key={key}
						className="absolute size-[42%]"
						style={{ left: `${left}%`, bottom: `${100 - (floor ?? 0) - up}%` }}
					>
						<FoodArt name={key} className="size-full" />
					</span>
				);
			})}
			<ToolArt tool={tool} className="absolute inset-0 size-full" />
		</span>
	);
}
