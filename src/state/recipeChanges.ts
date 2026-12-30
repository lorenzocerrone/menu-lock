/**
 * What was changed in a recipe, by whom and when: asked from the server when someone looks, and not
 * kept on the phone. And changing one, which needs a connection: unlike the plan, it never waits here.
 */
import { useEffect, useState } from "react";
import { type Change, readChanges } from "../lib/own";
import type { AppChange, AppWish } from "../lib/recipeChanges";
import { toast } from "../ui/toast";
import { post } from "./post";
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

/** Changes recipes for everyone, all or none; what is new arrives over the live connection. Says so when it can't. */
export async function changeRecipe(wish: AppWish | readonly AppWish[]): Promise<boolean> {
	const how = await post("recipe", wish, fetch);
	if (how === "saved") return true;
	toast(how === "refused" ? "That can't be done any more" : "Not saved: no connection");
	if (how === "unreachable") void checkSession();
	return false;
}

/** Saves an edited recipe for everyone. `refused`: it isn't what the change was made from any more. */
export async function saveRecipe(
	change: Omit<AppChange, "do">,
): Promise<"saved" | "refused" | "unreachable"> {
	const how = await post("recipe", { do: "change", ...change } satisfies AppChange, fetch);
	if (how === "unreachable") void checkSession();
	return how;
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
