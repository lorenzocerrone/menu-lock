import { create } from "zustand";

/** Something to do about it, on the toast itself. */
type Action = { label: string; run: () => void };
type ToastState = { message: string | null; action: Action | null; id: number };

/** The one toast on screen (a new one replaces it). */
export const useToast = create<ToastState>(() => ({ message: null, action: null, id: 0 }));

let timer: ReturnType<typeof setTimeout> | undefined;

/** Confirm something that just happened: "List copied", or "Milk: bought" with an Undo. */
export function toast(message: string, action: Action | null = null): void {
	clearTimeout(timer);
	useToast.setState((s) => ({ message, action, id: s.id + 1 }));
	timer = setTimeout(dismissToast, action ? 6000 : 2600);
}

export function dismissToast(): void {
	clearTimeout(timer);
	useToast.setState({ message: null, action: null });
}

/** Copy text to the clipboard, then confirm with `message`. */
export async function copyText(text: string, message: string): Promise<void> {
	try {
		await navigator.clipboard.writeText(text);
		toast(message);
	} catch {
		toast("Couldn't copy");
	}
}
