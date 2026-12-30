/**
 * Whether the login in front of the app (Cloudflare Access) has expired, and
 * whether who is signed in is on the household's list, and whether the server can
 * read the plan it has. The service worker keeps
 * showing the cached app, so nothing else would say so. Where there is no
 * server (local, tests) neither is ever a problem.
 */
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

/** Says who is signed in (worker/handle.ts). Never in the service worker's cache. */
const ME = `${import.meta.env.BASE_URL}api/me`;

/** Outside the app's routes and its cache: public/_redirects sends it back to the app. */
export const SIGN_IN = `${import.meta.env.BASE_URL}signin`;

/** Access's own: ends the login, so that another address can be used. */
export const SIGN_OUT = "/cdn-cgi/access/logout";

type Session = {
	signedOut: boolean;
	/** Why someone who is signed in gets nothing from the server, in its words. */
	refused: string | null;
	/** Why nobody gets anything now, in the same way. */
	stopped: string | null;
	/** Who is signed in, by first name; `null` when nobody said. */
	name: string | null;
};
const FINE: Session = { signedOut: false, refused: null, stopped: null, name: null };

/** How things stand, or `null` when there is no telling (offline). */
export async function askSession(fetcher: typeof fetch): Promise<Session | null> {
	try {
		const response = await fetcher(ME, {
			cache: "no-store",
			// Access answers an expired login with a redirect to its login page, or with
			// a 401 when the request says it comes from a script.
			redirect: "manual",
			headers: { "X-Requested-With": "XMLHttpRequest" },
		});
		if (response.type === "opaqueredirect" || response.status === 401)
			return { ...FINE, signedOut: true };
		// Where there is no server the answer may be the app's own page.
		const said = await response.json().catch(() => null);
		const words = (value: unknown) => (typeof value === "string" ? value : null);
		if (response.status === 403) return { ...FINE, refused: words(said?.refused) };
		if (!response.ok) return FINE;
		return { ...FINE, stopped: words(said?.stopped), name: words(said?.name) };
	} catch {
		return null;
	}
}

const session = createStore<Session>()(() => FINE);

/** Look how things stand. */
export async function checkSession(): Promise<void> {
	const now = await askSession(fetch);
	if (now) session.setState(now);
}

/** The server let this phone in. */
export function letIn(): void {
	session.setState(({ name }) => ({ ...FINE, name }));
}

/** Check now, and whenever the app is looked at again or is back online. */
export function startSessionCheck(): void {
	void checkSession();
	window.addEventListener("online", () => void checkSession());
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "visible") void checkSession();
	});
}

/** Who is signed in, or `null` when that isn't known. */
export function useName(): string | null {
	return useStore(session, (s) => s.name);
}

export function useSignedOut(): boolean {
	return useStore(session, (s) => s.signedOut);
}

/** Why the server gives this person nothing, or `null`. */
export function useRefused(): string | null {
	return useStore(session, (s) => s.refused);
}

/** Why the server gives nobody anything now, or `null`. */
export function useStopped(): string | null {
	return useStore(session, (s) => s.stopped);
}
