/**
 * The server's front door. Only /api/* gets here; everything else is a static
 * file that Cloudflare serves without running this.
 */
import { type FetchKeys, isSignedIn } from "./access";

export type Env = {
	HOUSEHOLD: { getByName(name: string): { fetch(request: Request): Promise<Response> } };
	ACCESS_TEAM: string;
	ACCESS_AUD: string;
	/** "1" on a developer's own machine only (tests/server); never in wrangler.jsonc. */
	NO_LOGIN?: string;
};

/** The live list; and to read, everything that was bought and every meal that was cooked. */
const LIST = "/api/household";
export const PURCHASES = "/api/purchases";
export const HISTORY = "/api/history";

/** One household for now, but its data is stored under a name of its own. */
const HOUSEHOLD = "home";

export async function handle(
	request: Request,
	env: Env,
	fetchKeys: FetchKeys,
	now: number,
): Promise<Response> {
	const url = new URL(request.url);
	if (![LIST, PURCHASES, HISTORY].includes(url.pathname))
		return new Response("Not found", { status: 404 });

	const token = request.headers.get("Cf-Access-Jwt-Assertion");
	const access = { team: env.ACCESS_TEAM, aud: env.ACCESS_AUD };
	if (env.NO_LOGIN !== "1" && !(await isSignedIn(token, access, fetchKeys, now)))
		return new Response("Sign in first", { status: 403 });

	if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
	// Browsers let any site open a WebSocket here with the visitor's login; only ours may.
	if (
		request.headers.get("Upgrade") === "websocket" &&
		request.headers.get("Origin") !== url.origin
	)
		return new Response("Wrong origin", { status: 403 });

	return env.HOUSEHOLD.getByName(HOUSEHOLD).fetch(request);
}
