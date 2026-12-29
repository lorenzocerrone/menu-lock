import { useEffect } from "react";

/** Keeps the screen on while the page is shown, where the browser can. */
export function useScreenOn(on: boolean): void {
	useEffect(() => {
		if (!on || !("wakeLock" in navigator)) return;
		let lock: WakeLockSentinel | null = null;
		let left = false;
		const ask = async () => {
			if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
			try {
				const got = await navigator.wakeLock.request("screen");
				if (left) await got.release();
				else lock = got;
			} catch {
				// The battery is low, or it isn't allowed: the screen goes off as usual.
			}
		};
		ask();
		// The browser takes it back whenever the page is hidden.
		document.addEventListener("visibilitychange", ask);
		return () => {
			left = true;
			document.removeEventListener("visibilitychange", ask);
			lock?.release().catch(() => {});
		};
	}, [on]);
}
