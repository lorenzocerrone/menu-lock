import { AnimatePresence, motion } from "motion/react";
import { spring } from "./motion";
import { dismissToast, useToast } from "./toast";

/** Where toasts appear: a small ink label above the tab strip. */
export function Toasts() {
	const { message, action, id } = useToast();
	return (
		<div
			role="status"
			aria-live="polite"
			data-testid="toast"
			className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 wide:bottom-8"
		>
			<AnimatePresence>
				{message ? (
					<motion.div
						key={id}
						initial={{ opacity: 0, y: 12 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: 8 }}
						transition={spring}
						className="flex max-w-full items-center rounded-card bg-ink px-4 font-mono text-paper text-sm shadow-lift"
					>
						<span className="min-w-0 truncate py-2.5">{message}</span>
						{action ? (
							<button
								type="button"
								onClick={() => {
									action.run();
									dismissToast();
								}}
								className="pointer-events-auto -mr-4 min-h-11 shrink-0 px-4 font-bold underline underline-offset-4"
							>
								{action.label}
							</button>
						) : null}
					</motion.div>
				) : null}
			</AnimatePresence>
		</div>
	);
}
