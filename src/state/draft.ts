/**
 * A recipe being edited, kept on this phone as it is typed, so that closing the app loses nothing.
 * Only here: it is sent when someone saves it, and never by itself.
 */
import { type Draft, readDraft } from "../lib/recipeForm";
import { browserStorage, STORAGE_KEY } from "./storage";

const keyOf = (id: string) => STORAGE_KEY.replace(/state$/, `draft.${id}`);

/** What was typed for this recipe and not saved yet. */
export function loadDraft(id: string, storage = browserStorage()): Draft | null {
	try {
		return readDraft(JSON.parse(storage?.getItem(keyOf(id)) ?? "null"));
	} catch {
		return null;
	}
}

/** `null`: there is nothing to keep any more. */
export function keepDraft(id: string, draft: Draft | null, storage = browserStorage()): void {
	try {
		if (draft) storage?.setItem(keyOf(id), JSON.stringify(draft));
		else storage?.removeItem(keyOf(id));
	} catch {
		// A full or blocked storage: it is still on the screen.
	}
}
