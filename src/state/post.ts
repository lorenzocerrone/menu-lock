/**
 * What the app asks of the server at once, for everyone: changing a recipe, starting over. Unlike a
 * change to the plan it never waits on the phone.
 */

/** `refused`: the server won't, because of what there is now. `unreachable`: it may work later. */
export async function post(
	to: "recipe" | "erase",
	wish: unknown,
	fetcher: typeof fetch,
): Promise<"saved" | "refused" | "unreachable"> {
	try {
		const response = await fetcher(`${import.meta.env.BASE_URL}api/${to}`, {
			method: "POST",
			cache: "no-store",
			// An expired login answers with a redirect to its own page.
			redirect: "manual",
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
