import { useSyncExternalStore } from "react";

const query = () => matchMedia("(min-width: 1024px)");

/** Whether two things fit side by side: a computer, or a tablet on its side. */
export function useWide(): boolean {
	return useSyncExternalStore(
		(changed) => {
			const wide = query();
			wide.addEventListener("change", changed);
			return () => wide.removeEventListener("change", changed);
		},
		() => query().matches,
	);
}
