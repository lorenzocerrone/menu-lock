/**
 * The sound of a timer that is done. Each device has its own switch, and a browser only lets a
 * page make a sound after someone has touched it, so there is a third state: blocked.
 */
import { useEffect } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { browserStorage, STORAGE_KEY } from "./storage";

const KEY = STORAGE_KEY.replace(/state$/, "muted");
const EVERY_MS = 2_000;

const stored = () => {
	try {
		return browserStorage()?.getItem(KEY) === "yes";
	} catch {
		return false;
	}
};

const sound = createStore<{ muted: boolean; allowed: boolean }>()(() => ({
	muted: stored(),
	allowed: false,
}));

let context: AudioContext | null = null;

/** Call it while a tap or a key is being handled: that is what allows the sound. */
export function wakeSound(): void {
	if (typeof AudioContext === "undefined") return;
	if (!context) {
		const made = new AudioContext();
		const look = () => sound.setState({ allowed: made.state === "running" });
		made.onstatechange = look;
		context = made;
		look();
	}
	if (context.state !== "running") context.resume().catch(() => {});
}

export function setMuted(muted: boolean): void {
	sound.setState({ muted });
	try {
		browserStorage()?.setItem(KEY, muted ? "yes" : "no");
	} catch {
		// Then it is for this visit only.
	}
}

/** Two short notes. */
function beep(on: AudioContext): void {
	for (const [after, pitch] of [
		[0, 880],
		[0.22, 1175],
	] as const) {
		const at = on.currentTime + after;
		const note = on.createOscillator();
		const volume = on.createGain();
		note.frequency.value = pitch;
		// Swells and fades: cut off at once, it clicks.
		volume.gain.setValueAtTime(0.0001, at);
		volume.gain.exponentialRampToValueAtTime(0.5, at + 0.02);
		volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
		note.connect(volume).connect(on.destination);
		note.start(at);
		note.stop(at + 0.21);
	}
}

/** Rings while `ringing`, on a screen that is open. Says whether it can be heard. */
export function useSound(ringing: boolean): "on" | "off" | "blocked" {
	const { muted, allowed } = useStore(sound);
	useEffect(() => {
		// The first touch anywhere on the screen allows it.
		document.addEventListener("pointerup", wakeSound);
		document.addEventListener("keydown", wakeSound);
		return () => {
			document.removeEventListener("pointerup", wakeSound);
			document.removeEventListener("keydown", wakeSound);
		};
	}, []);
	useEffect(() => {
		if (!ringing || muted || !allowed) return;
		const ring = () => context && beep(context);
		ring();
		const timer = setInterval(ring, EVERY_MS);
		return () => clearInterval(timer);
	}, [ringing, muted, allowed]);
	return muted ? "off" : allowed ? "on" : "blocked";
}
