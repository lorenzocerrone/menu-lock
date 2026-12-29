import { Link } from "@tanstack/react-router";
import { isDone } from "../lib/cooking";
import { formatCookingAt, formatNextTimer } from "../lib/format";
import { useApp, useCookingView } from "../state/app";
import { wakeSound } from "../state/sound";
import { useNow } from "./useNow";

/** On every other screen: what is being cooked, and the way back to it. */
export function CookingStrip() {
	const cooking = useApp((s) => s.cooking);
	const view = useCookingView();
	const timers = cooking?.timers ?? [];
	const now = useNow(timers.length > 0);
	if (!cooking) return null;
	const done = timers.some((timer) => isDone(timer, now));
	return (
		<Link
			to="/cook"
			onClick={wakeSound}
			className={`sticky top-2 z-10 mt-3 flex min-h-11 items-center justify-between gap-3 rounded-card border border-rule-soft px-4 font-mono text-sm shadow-lift ${done ? "bg-sienna text-on-sienna" : "bg-inset text-ink"}`}
		>
			<span className="min-w-0 truncate">
				{formatCookingAt(view?.recipe.title ?? cooking.recipe, view?.step ?? cooking.step)}
			</span>
			<span className="shrink-0 font-bold">{formatNextTimer(timers, now) || "›"}</span>
		</Link>
	);
}
