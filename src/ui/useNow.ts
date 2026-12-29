import { useEffect, useReducer } from "react";

/** The time, in milliseconds. Draws again twice a second while something is `running`. */
export function useNow(running: boolean): number {
	const [, again] = useReducer((n: number) => n + 1, 0);
	useEffect(() => {
		if (!running) return;
		const timer = setInterval(again, 500);
		return () => clearInterval(timer);
	}, [running]);
	return Date.now();
}
