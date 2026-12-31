import { Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import type { Recipe } from "../lib/data";
import { formatRecipeMeta } from "../lib/format";
import { RecipeArt } from "./Art";
import { SmallHearts } from "./Hearts";
import { spring } from "./motion";
import { imageTransition } from "./recipeImage";

type Props = {
	recipe: Recipe;
	index: number;
	/** When it is planned ("Fri 31"), written on the tape; empty when it isn't. */
	planned: string;
	/** When it was last cooked, in words; only where that matters. */
	cooked?: string | undefined;
	/** While recipes are being selected: a tap selects this one instead of opening it. */
	select?: { on: boolean; flip: () => void } | undefined;
};

/** A recipe as a taped index card, tilted a little; the whole card opens the recipe, or selects it. */
export function RecipeCard({ recipe, index, planned, cooked, select }: Props) {
	const content = (
		<>
			<RecipeArt
				recipe={recipe}
				className="block aspect-[3/2] w-full rounded-[5px]"
				style={imageTransition(recipe)}
			/>
			<h3 className="mt-2.5 text-balance px-0.5 font-bold text-[0.95rem] leading-tight">
				{recipe.title}
			</h3>
			{planned ? <span className="sr-only">planned: {planned}</span> : null}
			<SmallHearts recipe={recipe.id} />
			{cooked ? <p className="mt-0.5 font-mono text-[0.68rem] text-sienna">{cooked}</p> : null}
			<p className="mt-1.5 flex flex-wrap gap-x-2 px-0.5 font-mono text-[0.68rem] text-muted">
				{formatRecipeMeta(recipe).map((part) => (
					<span key={part} className="whitespace-nowrap">
						{part}
					</span>
				))}
			</p>
			{recipe.tags.length > 0 ? (
				<p className="mt-0.5 flex flex-wrap gap-x-2 px-0.5 font-mono text-[0.68rem] text-muted">
					{recipe.tags.map((tag) => (
						<span key={tag} className="whitespace-nowrap">
							{tag}
						</span>
					))}
				</p>
			) : null}
		</>
	);
	return (
		<motion.li
			layout
			initial={{ opacity: 0, y: 12 }}
			animate={{ opacity: 1, y: 0, rotate: index % 2 === 0 ? -0.8 : 0.7 }}
			exit={{ opacity: 0, scale: 0.9 }}
			transition={spring}
			className="relative rounded-card border border-rule-soft bg-inset shadow-lift"
		>
			{planned ? (
				<span
					aria-hidden="true"
					className="tape tape-label -top-3 left-1/2 -translate-x-1/2 -rotate-2"
				>
					{planned}
				</span>
			) : (
				<span className="tape -top-2 left-1/2 -translate-x-1/2 -rotate-2" />
			)}
			{select ? (
				<button
					type="button"
					aria-pressed={select.on}
					onClick={select.flip}
					className={`block w-full rounded-card p-2 pb-3 text-left ${select.on ? "outline-2 outline-sienna" : ""}`}
				>
					<span
						aria-hidden="true"
						className={`absolute top-3.5 right-3.5 z-1 flex size-7 items-center justify-center rounded-card border-2 border-sienna font-bold font-mono ${select.on ? "bg-sienna text-on-sienna" : "bg-inset"}`}
					>
						{select.on ? "✓" : ""}
					</span>
					{content}
				</button>
			) : (
				<Link
					to="/recipe/$id"
					params={{ id: recipe.id }}
					// The list's filters stay in the address behind it; the recipe page needs none of them.
					search={{}}
					viewTransition
					className="block p-2 pb-3"
				>
					{content}
				</Link>
			)}
		</motion.li>
	);
}
