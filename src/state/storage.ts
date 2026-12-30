/**
 * The localStorage boundary (REWRITE_PLAN §5.7). The shape of what is stored
 * is in src/lib/stored.ts; this file only reads and writes it. The store that
 * calls it is in app.ts.
 */
import type { Dictionary } from "../lib/data";
import type { IsoDate } from "../lib/dates";
import { HOME } from "../lib/household";
import { NO_OWN, type Own, readOwn } from "../lib/own";
import { decodeStored, encodeStored, hasSomething, type StoredState } from "../lib/stored";
import { newId } from "./newId";

/**
 * The key this build stores its state under. A preview gets its own, so it never
 * touches the live app's data even where the two share an origin. So does each household
 * but the first: what a phone has of one is never shown in another, nor sent there, and
 * is still there if that person comes back.
 */
export function storageKey(preview: string | undefined, household: string = HOME): string {
	const app = preview ? `menu-lock.${preview}` : "menu-lock";
	return household === HOME ? `${app}.state` : `${app}.in.${household}.state`;
}

/** The branch in a preview build, undefined otherwise. */
export const PREVIEW: string | undefined = import.meta.env.VITE_PREVIEW || undefined;

/** The browser's localStorage, or `null` where it is refused (private mode, blocked site data). */
export function browserStorage(): Storage | null {
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

/** Where it is kept which household this phone shows. */
const SHOWN_KEY = storageKey(PREVIEW).replace(/state$/, "household");

/** The household this phone shows, by id. Without a word about it, it is the first: phones had no other before. */
export function loadShown(storage: Pick<Storage, "getItem"> | null): string {
	const id = storage && read(storage, SHOWN_KEY);
	return id && /^[a-z][a-z0-9-]*$/.test(id) ? id : HOME;
}

/** Show another one from the next start on; `false` when this phone can't keep that. */
export function saveShown(storage: Storage | null, household: string): boolean {
	write(storage, SHOWN_KEY, household);
	return loadShown(storage) === household;
}

/** Set when a phone changes from a household it had something of, until that was seen. */
const MOVED_KEY = storageKey(PREVIEW).replace(/state$/, "moved");

/** The phone changes to another household. */
export function saveMoved(storage: Storage | null, from: string): void {
	const key = storageKey(PREVIEW, from);
	if (storage && hasSomething(read(storage, key))) write(storage, MOVED_KEY, "yes");
}
export const loadMoved = (storage: Pick<Storage, "getItem"> | null): boolean =>
	storage !== null && read(storage, MOVED_KEY) === "yes";
export const seenMoved = (storage: Storage | null): void => write(storage, MOVED_KEY, "");

/** The household on this page, for as long as it is open: another one means loading the page again. */
export const SHOWN = loadShown(browserStorage());

export const STORAGE_KEY = storageKey(PREVIEW, SHOWN);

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

/** Write the state. Failures (quota, private mode) are ignored on purpose, here and below. */
export function saveStored(
	storage: Pick<Storage, "setItem"> | null,
	state: StoredState,
	key: string = STORAGE_KEY,
): void {
	// When it fails: the server has the plan, and what it doesn't have is still in memory.
	write(storage, key, encodeStored(state));
}

/** Where the household's own recipes are kept: apart, so that a tick doesn't write them again. */
export const OWN_KEY = STORAGE_KEY.replace(/state$/, "recipes");

/** The household's own recipes, as this phone last got them. */
export function loadOwn(storage: Pick<Storage, "getItem"> | null, key: string = OWN_KEY): Own {
	const raw = storage && read(storage, key);
	try {
		return (raw && readOwn(JSON.parse(raw))) || NO_OWN;
	} catch {
		return NO_OWN; // the server sends them again
	}
}

/** Keep them. When it fails, the phone still has the old ones, says so, and gets these again. */
export function saveOwn(
	storage: Pick<Storage, "setItem"> | null,
	own: Own,
	key: string = OWN_KEY,
): void {
	write(storage, key, JSON.stringify(own));
}

function write(storage: Pick<Storage, "setItem"> | null, key: string, text: string): void {
	try {
		storage?.setItem(key, text);
	} catch {
		// See above: nothing is lost.
	}
}
