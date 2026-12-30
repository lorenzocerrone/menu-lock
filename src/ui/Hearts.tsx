import { formatHearts, formatLikedBy } from "../lib/format";
import { hasHeart, likedBy } from "../lib/hearts";
import { useApp } from "../state/app";

function Heart({ on, className }: { on: boolean; className: string }) {
	return (
		<svg
			viewBox="0 0 24 24"
			aria-hidden="true"
			className={`${className} stroke-current ${on ? "fill-current" : "fill-none"}`}
			strokeWidth="2"
			strokeLinejoin="round"
		>
			<path d="M12 20.5C5.5 15.6 3 12.4 3 8.9 3 6.2 5.1 4.2 7.6 4.2c1.8 0 3.4 1 4.4 2.7 1-1.7 2.6-2.7 4.4-2.7C18.9 4.2 21 6.2 21 8.9c0 3.5-2.5 6.7-9 11.6z" />
		</svg>
	);
}

const useLikedBy = (recipe: string) => {
	const hearts = useApp((s) => s.hearts);
	const people = useApp((s) => s.people);
	return likedBy(hearts, recipe, people);
};

/** Puts this person's heart on a recipe, or takes it off. Not there while nobody knows whose phone this is. */
export function HeartButton({ recipe }: { recipe: string }) {
	const you = useApp((s) => s.you);
	const on = useApp((s) => s.you !== null && hasHeart(s.hearts, recipe, s.you));
	const setHeart = useApp((s) => s.setHeart);
	if (you === null) return null;
	return (
		<button
			type="button"
			aria-label="I like this"
			aria-pressed={on}
			onClick={() => setHeart(recipe, !on)}
			className="flex size-11 shrink-0 items-center justify-center text-sienna"
		>
			<Heart on={on} className="size-6" />
		</button>
	);
}

/** On a recipe's page: "Liked by Ada and Bob". */
export function LikedBy({ recipe }: { recipe: string }) {
	const names = useLikedBy(recipe);
	return names.length > 0 ? (
		<p className="mt-1 font-mono text-sienna text-xs">{formatLikedBy(names)}</p>
	) : null;
}

/** The same in a list of recipes: a small heart and the names. */
export function SmallHearts({ recipe }: { recipe: string }) {
	const names = useLikedBy(recipe);
	return names.length > 0 ? (
		<span className="mt-0.5 flex items-center gap-1 font-mono text-[0.68rem] text-sienna">
			<Heart on className="size-3 shrink-0" />
			<span className="sr-only">Liked by </span>
			<span className="min-w-0 truncate">{formatHearts(names)}</span>
		</span>
	) : null;
}
