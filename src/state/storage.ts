/**
 * The localStorage boundary (REWRITE_PLAN §5.7). The shape of what is stored
 * is in src/lib/stored.ts; this file only reads and writes it. The store that
 * calls it is in app.ts.
 */
import type { Dictionary } from "../lib/data";
import type { IsoDate } from "../lib/dates";
import { decodeStored, encodeStored, type StoredState } from "../lib/stored";
import { newId } from "./newId";

/**
 * The key this build stores its state under. A preview gets its own, so it never
 * touches the live app's data even where the two share an origin.
 */
export function storageKey(preview: string | undefined): string {
	return preview ? `menu-lock.${preview}.state` : "menu-lock.state";
}

/** The branch in a preview build, undefined otherwise. */
export const PREVIEW: string | undefined = import.meta.env.VITE_PREVIEW || undefined;

export const STORAGE_KEY = storageKey(PREVIEW);

/** The browser's localStorage, or `null` where it is refused (private mode, blocked site data). */
export function browserStorage(): Storage | null {
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

function read(storage: Pick<Storage, "getItem">, key: string): string | null {
	try {
		return storage.getItem(key);
	} catch {
		return null;
	}
}

/** The state stored on this phone as of `today`, if any. */
export function loadStored(
	storage: Pick<Storage, "getItem"> | null,
	today: IsoDate,
	dictionary: Dictionary,
	key: string = STORAGE_KEY,
): StoredState | null {
	if (!storage) return null;
	const raw = read(storage, key);
	return raw === null ? null : decodeStored(raw, today, dictionary, newId);
}

/** Write the state. Failures (quota, private mode) are ignored on purpose. */
export function saveStored(
	storage: Pick<Storage, "setItem"> | null,
	state: StoredState,
	key: string = STORAGE_KEY,
): void {
	try {
		storage?.setItem(key, encodeStored(state));
	} catch {
		// Nothing to do: the server has the plan, and what it doesn't have is still in memory.
	}
}
