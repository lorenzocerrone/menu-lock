/**
 * What was changed in a recipe, by whom and when: asked from the server when someone looks, and not
 * kept on the phone. And changing one, which needs a connection: unlike the plan, it never waits here.
 */
import { useEffect, useState } from "react";
import { type Change, readChanges } from "../lib/own";
import type { AppWish } from "../lib/recipeChanges";
import { toast } from "../ui/toast";
import { checkSession } from "./session";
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

/** `refused`: the server won't, because of what there is now. `unreachable`: it may work later. */
export async function sendWish(
	wish: AppWish | readonly AppWish[],
	fetcher: typeof fetch,
): Promise<"saved" | "refused" | "unreachable"> {
	try {
		const response = await fetcher(`${import.meta.env.BASE_URL}api/recipe`, {
			method: "POST",
			cache: "no-store",
			redirect: "manual", // as above
			headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
			body: JSON.stringify(wish),
		});
		if (response.status === 409) return "refused";
		// Where there is no server the answer may be the app's own page.
		const said = response.ok ? await response.json() : null;
		return said?.saved === true ? "saved" : "unreachable";
	} catch {
		return "unreachable";
	}
}

/** Changes recipes for everyone, all or none; what is new arrives over the live connection. Says so when it can't. */
export async function changeRecipe(wish: AppWish | readonly AppWish[]): Promise<boolean> {
	const how = await sendWish(wish, fetch);
	if (how === "saved") return true;
	toast(how === "refused" ? "That can't be done any more" : "Not saved: no connection");
	if (how === "unreachable") void checkSession();
	return false;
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
