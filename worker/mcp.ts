/**
 * What an AI app (Claude, or another that speaks MCP) can do here
 * (docs/ROADMAP.md, step P): look at the plan and find recipes. The login is
 * Cloudflare Access's, which acts as the OAuth server; by the time a request
 * gets here, handle.ts knows it is one of the household.
 *
 * MCP is JSON-RPC over POST. A server that only offers tools and keeps no
 * session needs few messages, so there is no library:
 * https://modelcontextprotocol.io/specification/2025-11-25/basic/transports
 * What the tools say is in src/lib/assistant.ts.
 */
import { z } from "zod";
import { DATA } from "../src/dataset";
import {
	type Answer,
	describeWeek,
	lastCooked,
	searchRecipes,
	showRecipe,
} from "../src/lib/assistant";
import { type IsoDate, isoDateIn } from "../src/lib/dates";
import type { Shared } from "../src/lib/edits";
import { facets } from "../src/lib/filters";
import { type CookedMeal, cookedBefore } from "../src/lib/history";
import { MAX_SERVINGS } from "../src/lib/planCodec";

/**
 * The versions spoken, newest first. A newer client that finds neither gets a
 * plain 400 and falls back to `initialize`, which settles on one of these.
 */
const VERSIONS = ["2025-11-25", "2025-06-18"];

/** Web pages that may call this; Claude itself calls from its servers. */
const ORIGINS = ["https://claude.ai", "https://claude.com"];

/** An AI app doesn't say which day it is where it is asked, so it is the household's. */
const TIME_ZONE = "Europe/Zurich";

/** The household as a tool sees it: what it shares, and the meals that are no longer in the plan. */
export type Look = { shared: Shared; recorded: CookedMeal[] };
/** What the tools need of the household (household.ts). */
export type HouseholdTools = { look(): Promise<Look> };

type Tool = {
	name: string;
	title: string;
	description: string;
	/** What it takes: checked, and shown to the AI app as JSON Schema. */
	input: z.ZodType;
	annotations: { readOnlyHint: boolean; destructiveHint: boolean; openWorldHint: false };
	run(input: unknown, household: HouseholdTools, today: IsoDate): Promise<Answer>;
};
/** So that `run` gets what `input` describes. */
const tool = <Input extends z.ZodType>(
	about: Omit<Tool, "input" | "run"> & {
		input: Input;
		run(input: z.infer<Input>, household: HouseholdTools, today: IsoDate): Promise<Answer>;
	},
): Tool => about as Tool;

/** Claude can use these without asking first, and wants both of the first two said. */
const READS = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;

/** When each recipe was last cooked, and what is planned. */
function datesIn({ shared, recorded }: Look, today: IsoDate) {
	const { plan } = shared;
	const cooked = lastCooked([...recorded, ...cookedBefore(plan, today, DATA)]);
	return { cooked, planned: plan, today };
}

const { tags, cuisines } = facets(DATA.recipes);

const TOOLS: Tool[] = [
	tool({
		name: "get_week",
		title: "See the plan",
		description:
			"Shows the household's meal plan in menu.lock from today on: every planned meal with its day, servings, id and what is still to buy for it, and which of the next 7 days are free. Also says what day today is.",
		input: z.strictObject({}),
		annotations: READS,
		run: async (_, household, today) => describeWeek((await household.look()).shared, today, DATA),
	}),
	tool({
		name: "search_recipes",
		title: "Find recipes",
		description:
			"Finds recipes in the household's collection in menu.lock. Everything given must fit; with nothing given it lists them all. For each: time, servings, tags, id, when it was last cooked and when it is planned. get_recipe has the ingredients and steps.",
		input: z.strictObject({
			words: z.string().optional().describe("Words in the title or description, in English"),
			ingredients: z
				.array(z.string().trim().min(1))
				.optional()
				.describe('Ingredients the recipe must all have, in English, such as "chicken" or "leek"'),
			max_minutes: z
				.number()
				.positive()
				.optional()
				.describe("The most minutes, preparing and cooking together"),
			tags: z.array(z.enum(tags)).optional().describe("Tags the recipe must all have"),
			cuisine: z.enum(cuisines).optional(),
			vegetarian: z
				.boolean()
				.optional()
				.describe("true: only without meat and fish; false: only with"),
		}),
		annotations: READS,
		run: async (search, household, today) =>
			searchRecipes(search, datesIn(await household.look(), today), DATA),
	}),
	tool({
		name: "get_recipe",
		title: "Read a recipe",
		description:
			"Shows one recipe from menu.lock with all its ingredients, amounts and steps. The amounts are for the servings asked for.",
		input: z.strictObject({
			recipe: z.string().describe("The recipe's id, from search_recipes"),
			servings: z
				.number()
				.int()
				.min(1)
				.max(MAX_SERVINGS)
				.optional()
				.describe("For how many; the recipe's own number if absent"),
		}),
		annotations: READS,
		run: async ({ recipe, servings }, household, today) =>
			showRecipe(recipe, servings, datesIn(await household.look(), today), DATA),
	}),
];

/** The tools as an AI app is told about them. */
const LISTED = TOOLS.map(({ run: _, input, ...about }) => ({
	...about,
	inputSchema: z.toJSONSchema(input),
}));

const messageSchema = z.object({
	jsonrpc: z.literal("2.0"),
	id: z.union([z.string(), z.number()]).optional(),
	/** Absent in an answer to something the server asked, and it never asks. */
	method: z.string().optional(),
	params: z.record(z.string(), z.unknown()).optional(),
});

type Reply = { result: unknown } | { error: { code: number; message: string } };
const failed = (code: number, message: string): Reply => ({ error: { code, message } });

async function reply(
	method: string,
	params: Record<string, unknown>,
	household: HouseholdTools,
	today: IsoDate,
): Promise<Reply> {
	switch (method) {
		case "initialize": {
			const wanted = VERSIONS.find((version) => version === params.protocolVersion);
			return {
				result: {
					protocolVersion: wanted ?? VERSIONS[0],
					capabilities: { tools: {} },
					serverInfo: { name: "menu.lock", version: "1" },
				},
			};
		}
		case "ping":
			return { result: {} };
		case "tools/list":
			return { result: { tools: LISTED } };
		case "tools/call":
			return call(params, household, today);
		default:
			return failed(-32601, "Method not found");
	}
}

/** Runs a tool. A mistake in what it was given is an answer too: one the AI app can act on. */
async function call(
	params: Record<string, unknown>,
	household: HouseholdTools,
	today: IsoDate,
): Promise<Reply> {
	const wanted = TOOLS.find(({ name }) => name === params.name);
	if (!wanted) return failed(-32602, "Unknown tool");
	const input = wanted.input.safeParse(params.arguments ?? {});
	const answer: Answer = input.success
		? await wanted.run(input.data, household, today)
		: { text: z.prettifyError(input.error), failed: true };
	return {
		result: { content: [{ type: "text", text: answer.text }], isError: answer.failed === true },
	};
}

const json = (body: Reply, id: string | number | null, status = 200) =>
	Response.json(
		{ jsonrpc: "2.0", id, ...body },
		{ status, headers: { "Cache-Control": "no-store" } },
	);

/** Answers one MCP request from someone of this household, at `now` (ms). */
export async function handleMcp(
	request: Request,
	household: HouseholdTools,
	now: number,
): Promise<Response> {
	if (request.method !== "POST")
		return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
	// Another site could otherwise use the visitor's login. Browsers ask first before
	// they send JSON across sites, and always say where a request comes from.
	const origin = request.headers.get("Origin");
	if (origin !== null && ![new URL(request.url).origin, ...ORIGINS].includes(origin))
		return new Response("Wrong origin", { status: 403 });
	if (!/^application\/json\s*(;|$)/i.test(request.headers.get("Content-Type") ?? ""))
		return new Response("Send JSON", { status: 415 });
	const version = request.headers.get("MCP-Protocol-Version");
	if (version !== null && !VERSIONS.includes(version))
		return new Response("Unsupported protocol version", { status: 400 });

	const sent: unknown = await request.json().catch(() => undefined);
	if (sent === undefined) return json(failed(-32700, "Not JSON"), null, 400);
	const message = messageSchema.safeParse(sent);
	if (!message.success) return json(failed(-32600, "Not a request"), null, 400);
	const { id, method, params = {} } = message.data;
	// Something it only tells us: nothing to answer.
	if (id === undefined || method === undefined) return new Response(null, { status: 202 });
	const today = isoDateIn(new Date(now), TIME_ZONE);
	return json(await reply(method, params, household, today), id);
}
