/**
 * The server's front door. Only /api/* gets here; everything else is a static
 * file that Cloudflare serves without running this.
 */
import { DATA } from "../src/dataset";
import type { Answer } from "../src/lib/assistant";
import { type IsoDate, isoDateIn } from "../src/lib/dates";
import { type Erase, eraseSchema } from "../src/lib/household";
import { readPeople, whoIs } from "../src/lib/people";
import { type AppChange, type AppWish, appWishesSchema } from "../src/lib/recipeChanges";
import { type FetchKeys, signedInAs } from "./access";
import { type HouseholdTools, handleMcp, TIME_ZONE } from "./mcp";

export type Env = {
	HOUSEHOLD: {
		getByName(name: string): {
			fetch(request: Request): Promise<Response>;
			/** Why phones get nothing now, if so. */
			stopped(): Promise<string | null>;
			/** Changes recipes for good, all or none; each another one. `person` is who asked. */
			changeRecipes(
				wishes: readonly (AppWish | AppChange)[],
				person: string,
				today: IsoDate,
			): Promise<Answer>;
			/** Erases for everyone; `false` when it can't. Not among the tools: an AI app may not. */
			erase(what: Erase, person: string, today: IsoDate): Promise<boolean>;
		} & HouseholdTools;
	};
	ACCESS_TEAM: string;
	ACCESS_AUD: string;
	/** Who belongs to the household (src/lib/people.ts): a secret, so it can be missing. */
	PEOPLE?: string;
	/** On a developer's own machine only (tests/server): the email to take everyone for. Never in wrangler.jsonc. */
	NO_LOGIN?: string;
};

/** The live list; and to read, everything that was bought and every meal that was cooked. */
const LIST = "/api/household";
export const PURCHASES = "/api/purchases";
export const HISTORY = "/api/history";
/** What was changed in the recipe `id`, by whom and when. */
export const CHANGES = "/api/recipe-changes";
/** Where the app changes recipes (`AppWish`, or a list of them; or an `AppChange`). */
const RECIPE = "/api/recipe";
/** Where the app starts over (`eraseSchema`). */
const ERASE = "/api/erase";
/** Who is signed in, or why they get nothing; and whether the shared plan is `stopped`. */
const ME = "/api/me";
/** For AI apps (mcp.ts). */
const MCP = "/api/mcp";

/** How the household is told whose phone connects. Always set here, whatever the phone says. */
export const PERSON = "X-Menu-Lock-Person";

export async function handle(
	request: Request,
	env: Env,
	fetchKeys: FetchKeys,
	now: number,
): Promise<Response> {
	const url = new URL(request.url);
	if (![LIST, PURCHASES, HISTORY, CHANGES, RECIPE, ERASE, ME, MCP].includes(url.pathname))
		return new Response("Not found", { status: 404 });

	const token = request.headers.get("Cf-Access-Jwt-Assertion");
	const access = { team: env.ACCESS_TEAM, aud: env.ACCESS_AUD };
	const email = env.NO_LOGIN || (await signedInAs(token, access, fetchKeys, now));
	if (email === null) return new Response("Sign in first", { status: 403 });
	const who = whoIs(email, readPeople(env.PEOPLE));
	const refused = "refused" in who;
	if (url.pathname === MCP) {
		const caller = refused
			? who
			: { person: who.id, household: env.HOUSEHOLD.getByName(who.household) };
		return handleMcp(request, caller, DATA, now);
	}

	const changes = url.pathname === RECIPE || url.pathname === ERASE;
	const method = changes ? "POST" : "GET";
	if (request.method !== method) return new Response("Method not allowed", { status: 405 });
	const headers = { "Cache-Control": "no-store" };
	if (refused) return Response.json(who, { status: 403, headers });
	if (changes) {
		// As below: another site could send this with the visitor's login.
		if (request.headers.get("Origin") !== url.origin)
			return new Response("Wrong origin", { status: 403 });
		const sent = await request.json().catch(() => null);
		const today = isoDateIn(new Date(now), TIME_ZONE);
		const household = env.HOUSEHOLD.getByName(who.household);
		let work: () => Promise<boolean>;
		if (url.pathname === ERASE) {
			const wish = eraseSchema.safeParse(sent);
			if (!wish.success) return new Response("Not something to erase", { status: 400 });
			work = () => household.erase(wish.data.erase, who.id, today);
		} else {
			const wishes = appWishesSchema.safeParse(sent);
			if (!wishes.success) return new Response("Not a change to a recipe", { status: 400 });
			work = async () => !(await household.changeRecipes(wishes.data, who.id, today)).failed;
		}
		// It may still run the code from before this question, for some minutes after a deploy.
		const saved = await work().catch(() => null);
		if (saved === null) return new Response("Try again in a minute", { status: 503, headers });
		return Response.json({ saved }, { status: saved ? 200 : 409, headers });
	}
	if (url.pathname === ME) {
		const { id, name } = who;
		// It may still run the code from before this question, for some minutes after a deploy.
		const stopped = await env.HOUSEHOLD.getByName(who.household)
			.stopped()
			.catch(() => null);
		return Response.json(stopped === null ? { id, name } : { id, name, stopped }, { headers });
	}
	// Browsers let any site open a WebSocket here with the visitor's login; only ours may.
	if (
		request.headers.get("Upgrade") === "websocket" &&
		request.headers.get("Origin") !== url.origin
	)
		return new Response("Wrong origin", { status: 403 });

	const named = new Request(request);
	named.headers.set(PERSON, who.id);
	return env.HOUSEHOLD.getByName(who.household).fetch(named);
}
