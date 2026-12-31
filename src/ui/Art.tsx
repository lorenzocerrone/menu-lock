import { type CSSProperties, useMemo } from "react";
import type { Dictionary, Recipe } from "../lib/data";
import { type SceneTool, tellingFoods } from "../lib/scene";
import { PLACEHOLDER_IMAGE } from "../lib/schema";
import { useApp } from "../state/app";
import { DRAWN } from "./drawn";
import { imageUrl } from "./recipeImage";

/** Every drawing is a symbol of this one file (`npm run art`). */
const ART = `${import.meta.env.BASE_URL}images/art.svg`;

/** The drawing of an ingredient or item; of its aisle when it has none of its own. */
function drawingOf(key: string, dictionary: Dictionary): string {
	if (DRAWN.has(key)) return key;
	const aisle = dictionary.entries.get(key)?.aisle ?? "Other";
	return `aisle_${aisle.toLowerCase().replace(/[^a-z]+/g, "_")}`;
}

/** An ingredient or an item. Decoration: its name is always beside it. */
export function FoodArt({ name, className = "size-8" }: { name: string; className?: string }) {
	const dictionary = useApp((s) => s.data.dictionary);
	return (
		<svg aria-hidden="true" className={`art shrink-0 ${className}`}>
			<use href={`${ART}#${drawingOf(name, dictionary)}`} />
		</svg>
	);
}

export function ToolArt({ tool, className = "size-12" }: { tool: SceneTool; className?: string }) {
	return (
		<svg aria-hidden="true" className={`art shrink-0 ${className}`}>
			<use href={`${ART}#tool_${tool}`} />
		</svg>
	);
}

/** The cloths that a dish without a drawing is served on. */
const CLOTHS = ["#a9b78f", "#e3b866", "#cf8463", "#8fa9b8", "#dda596", "#7fa39a", "#a38597"];
/** Where its ingredients lie on the plate, for one to five of them: x, y and size. */
const PLACES: readonly (readonly [number, number, number])[][] = [
	[[240, 160, 120]],
	[
		[204, 160, 86],
		[278, 162, 86],
	],
	[
		[240, 122, 76],
		[200, 188, 76],
		[280, 188, 76],
	],
	[
		[204, 126, 68],
		[276, 126, 68],
		[204, 196, 68],
		[276, 196, 68],
	],
	[
		[240, 104, 62],
		[184, 146, 62],
		[296, 146, 62],
		[206, 210, 62],
		[274, 210, 62],
	],
];

/** A recipe without a drawing of its own (the household's): its main ingredients on a plate. */
function OwnDish({ recipe, className, style }: ArtProps) {
	const dictionary = useApp((s) => s.data.dictionary);
	const foods = useMemo(
		() =>
			tellingFoods(
				recipe.lines.map(({ key }) => key),
				PLACES.length,
			),
		[recipe],
	);
	const cloth = [...recipe.id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
	return (
		<svg
			aria-hidden="true"
			viewBox="0 0 480 320"
			preserveAspectRatio="xMidYMid slice"
			className={className}
			style={style}
		>
			<rect width="480" height="320" fill={CLOTHS[cloth % CLOTHS.length]} />
			<path
				d={Array.from({ length: 13 }, (_, i) => `M${i * 40} 0V320`).join("")}
				stroke="#fbf3e0"
				strokeWidth="14"
				opacity=".3"
			/>
			<circle cx="245" cy="169" r="123" fill="#43382a" opacity=".2" />
			<circle cx="240" cy="160" r="122" fill="#fffaf0" stroke="#43382a" strokeWidth="2.6" />
			<circle cx="240" cy="160" r="98" fill="#f6eedd" stroke="#43382a" strokeWidth="1.6" />
			{(PLACES[foods.length - 1] ?? []).map(([x, y, size], i) => (
				<use
					key={foods[i]}
					href={`${ART}#${drawingOf(foods[i] ?? "", dictionary)}`}
					x={x - size / 2}
					y={y - size / 2}
					width={size}
					height={size}
				/>
			))}
		</svg>
	);
}

type ArtProps = {
	recipe: Recipe;
	/** Its size: the drawing is cut to fit, and the plate is always in the middle. */
	className: string;
	style?: CSSProperties;
};

/** A recipe's illustration. */
export function RecipeArt(props: ArtProps) {
	const { recipe, className, style } = props;
	if (recipe.image === PLACEHOLDER_IMAGE)
		return <OwnDish {...props} className={`art ${className}`} />;
	return (
		<img
			src={imageUrl(recipe)}
			alt=""
			loading="lazy"
			className={`art object-cover ${className}`}
			style={style}
		/>
	);
}
