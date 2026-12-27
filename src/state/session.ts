/**
 * Whether the login in front of the app (Cloudflare Access) has expired. The
 * service worker keeps showing the cached app, so nothing else would say so.
 * Where there is no login (local, tests) the answer is always "signed in".
 */
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

/**
 * A file that is never in the service worker's cache, so asking for it always
 * reaches the server. Whether it exists doesn't matter, only who answers.
 */
const PROBE = `${import.meta.env.BASE_URL}sw.js`;

/** Outside the app's routes and its cache: public/_redirects sends it back to the app. */
export const SIGN_IN = `${import.meta.env.BASE_URL}signin`;

/** True when the login has expired, false when it hasn't, `null` when there is no telling (offline). */
export async function askSignedOut(fetcher: typeof fetch): Promise<boolean | null> {
	try {
		const response = await fetcher(PROBE, {
			method: "HEAD",
			cache: "no-store",
			// Access answers an expired login with a redirect to its login page, or with
			// a 401 when the request says it comes from a script.
			redirect: "manual",
			headers: { "X-Requested-With": "XMLHttpRequest" },
		});
		return response.type === "opaqueredirect" || response.status === 401;
	} catch {
		return null;
	}
}

const session = createStore<{ signedOut: boolean }>()(() => ({ signedOut: false }));

/** Look whether the login still holds. */
export async function checkSession(): Promise<void> {
	const signedOut = await askSignedOut(fetch);
	if (signedOut !== null) session.setState({ signedOut });
}

/** Check now, and whenever the app is looked at again or is back online. */
export function startSessionCheck(): void {
	void checkSession();
	window.addEventListener("online", () => void checkSession());
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "visible") void checkSession();
	});
}

export function useSignedOut(): boolean {
	return useStore(session, (s) => s.signedOut);
}
