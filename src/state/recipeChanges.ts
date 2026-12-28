/**
 * What was changed in a recipe, by whom and when: asked from the server when someone looks, and not
 * kept on the phone.
 */
import { useEffect, useState } from "react";
import { type Change, readChanges } from "../lib/own";
import { useOffline } from "./sync";

/** Oldest first, or `null` when they can't be had. */
export async function askChanges(id: string, fetcher: typeof fetch): Promise<Change[] | null> {
	try {
		const url = `${import.meta.env.BASE_URL}api/recipe-changes?id=${encodeURIComponent(id)}`;
		// An expired login answers with a redirect to its own page, which is no list.
		const response = await fetcher(url, { cache: "no-store", redirect: "manual" });
		return response.ok ? readChanges(await response.json()) : null;
	} catch {
		return null;
	}
}

/** `undefined` while asking. Asks again for a newer `version`, and when the connection is back. */
export function useChanges(id: string, version: number): Change[] | null | undefined {
	const offline = useOffline();
	const [changes, setChanges] = useState<Change[] | null>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: these say when to ask again
	useEffect(() => {
		let gone = false;
		void askChanges(id, fetch).then((now) => {
			if (!gone) setChanges(now);
		});
		return () => {
			gone = true;
		};
	}, [id, version, offline]);
	return changes;
}
