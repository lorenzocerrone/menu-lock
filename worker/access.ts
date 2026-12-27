/**
 * Checks Cloudflare Access's own signature on a request, so the household's
 * data stays closed even if the login in front of the app is ever switched off
 * by mistake. (`ctx.access` would do this, but it isn't there in a Worker that
 * also serves static files.)
 */
export type Access = {
	/** "https://<team>.cloudflareaccess.com" */
	team: string;
	/** The Access application's audience tag. */
	aud: string;
};
type Key = JsonWebKey & { kid?: string };
export type FetchKeys = (team: string) => Promise<Key[]>;

const RSA = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };

const bytes = (part: string) =>
	Uint8Array.from(atob(part.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
const json = (part: string): Record<string, unknown> =>
	JSON.parse(new TextDecoder().decode(bytes(part)));

/**
 * The email of the person `token` is for, or `null` unless Access signed it for
 * this application and it is valid at `now` (ms).
 */
export async function signedInAs(
	token: string | null,
	access: Access,
	fetchKeys: FetchKeys,
	now: number,
): Promise<string | null> {
	if (!access.team || !access.aud) return null;
	const [head, body, signature, ...rest] = token?.split(".") ?? [];
	if (!head || !body || !signature || rest.length > 0) return null;
	try {
		const { alg, kid } = json(head);
		if (alg !== "RS256" || typeof kid !== "string") return null;
		const claims = json(body);
		const seconds = now / 1000;
		const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
		if (claims.iss !== access.team || !audience.includes(access.aud)) return null;
		if (typeof claims.email !== "string" || !claims.email) return null;
		if (typeof claims.exp !== "number" || claims.exp <= seconds) return null;
		if (typeof claims.nbf === "number" && claims.nbf > seconds + 60) return null;

		const jwk = (await fetchKeys(access.team)).find((key) => key.kid === kid);
		if (!jwk) return null;
		const key = await crypto.subtle.importKey("jwk", jwk, RSA, false, ["verify"]);
		const signed = new TextEncoder().encode(`${head}.${body}`);
		const genuine = await crypto.subtle.verify(RSA, key, bytes(signature), signed);
		return genuine ? claims.email : null;
	} catch {
		return null; // not a token, or its keys can't be had: closed
	}
}

/** Access's public keys, kept for ten minutes. They change every few weeks, with an overlap. */
export function keyCache(): FetchKeys {
	let kept: { keys: Key[]; until: number } | null = null;
	return async (team) => {
		if (kept && kept.until > Date.now()) return kept.keys;
		const response = await fetch(`${team}/cdn-cgi/access/certs`);
		if (!response.ok) throw new Error(`Access keys: ${response.status}`);
		const { keys } = (await response.json()) as { keys: Key[] };
		kept = { keys, until: Date.now() + 10 * 60_000 };
		return keys;
	};
}
