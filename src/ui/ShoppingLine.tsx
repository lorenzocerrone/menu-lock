import { motion } from "motion/react";
import { FoodArt } from "./Art";
import { spring } from "./motion";
import { Stamp } from "./Stamp";

type Props = {
	/** Its key in the dictionary, for its drawing. */
	food: string;
	name: string;
	quantity: string;
	/** The small print under the name: what it is for. */
	note: string;
	/** Bought, or at home already. */
	on: boolean;
	onBought: () => void;
	onHave: () => void;
	onBringBack: () => void;
};

/**
 * One line of shopping, on the receipt or for one meal: tap it when it is bought,
 * or "have it" when it is at home already. Struck through, a tap brings it back.
 */
export function ShoppingLine({
	food,
	name,
	quantity,
	note,
	on,
	onBought,
	onHave,
	onBringBack,
}: Props) {
	return (
		<motion.li layout transition={spring} className="relative font-mono text-sm">
			<button
				type="button"
				aria-pressed={on}
				onClick={on ? onBringBack : onBought}
				className={`flex min-h-13 w-full items-center gap-2.5 py-1 text-left ${on ? "text-faint" : ""}`}
			>
				<Stamp on={on} />
				<FoodArt
					name={food}
					className={`-mx-0.5 size-9 transition-[opacity,filter] ${on ? "opacity-35 grayscale" : ""}`}
				/>
				<span className="min-w-0 flex-1">
					<span className="flex items-baseline">
						<span className="strike min-w-0 truncate font-sans text-base" data-on={on}>
							{name}
						</span>
						<span className="mx-1.5 min-w-3 flex-1 -translate-y-1 border-rule border-b-2 border-dotted" />
						<span className="shrink-0">{quantity}</span>
					</span>
					<span className={`block truncate text-[0.65rem] text-muted ${on ? "" : "min-h-4 pr-16"}`}>
						{note}
					</span>
				</span>
			</button>
			{on ? null : (
				<button
					type="button"
					aria-label={`Have it: ${name}`}
					onClick={onHave}
					className="absolute right-0 bottom-0 flex h-11 w-16 items-end justify-end pb-1.5 text-[0.65rem] text-muted active:text-sienna"
				>
					<span className="border-rule border-b border-dotted">have it</span>
				</button>
			)}
		</motion.li>
	);
}
