/**
 * What an AI app (Claude, or another that speaks MCP) can do here
 * (docs/ROADMAP.md, step P): look at the plan, change it, and find recipes. The login is
 * Cloudflare Access's, which acts as the OAuth server; by the time a request
 * gets here, handle.ts knows who it is, and whether they are on the household's list.
 *
 * MCP is JSON-RPC over POST. A server that only offers tools and keeps no
 * session needs few messages, so there is no library:
 * https://modelcontextprotocol.io/specification/2025-11-25/basic/transports
 * What the tools say is in src/lib/assistant.ts.
 */
import { z } from "zod";
import {
	type Answer,
	describeWeek,
	lastCooked,
	searchRecipes,
	showRecipe,
} from "../src/lib/assistant";
import type { Data } from "../src/lib/data";
import { type IsoDate, isoDateIn } from "../src/lib/dates";
import type { Shared } from "../src/lib/edits";
import { facets } from "../src/lib/filters";
import { type CookedMeal, cookedBefore } from "../src/lib/history";
import { type Own, withOwn } from "../src/lib/own";
import { MAX_SERVINGS } from "../src/lib/planCodec";
import type { Wanted } from "../src/lib/planning";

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
export type HouseholdTools = {
	/** Its own recipes and ingredients. */
	recipes(): Promise<Own>;
	look(): Promise<Look>;
	change(wanted: Wanted, today: IsoDate): Promise<Answer>;
};

/** Who is asking (their id), by their login; or why they get nothing, which every tool then answers. */
export type Caller = { person: string; household: HouseholdTools } | { refused: string };

type Tool = {
	name: string;
	title: string;
	description: string;
	/** What it takes: checked, and shown to the AI app as JSON Schema. */
	input: z.ZodType;
	annotations: {
		readOnlyHint: boolean;
		destructiveHint: boolean;
		idempotentHint?: true;
		openWorldHint: false;
	};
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
/** Only adds. Like the others that change something, it may be sent again. */
const ADDS = {
	readOnlyHint: false,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: false,
} as const;
const CHANGES = { ...ADDS, destructiveHint: true } as const;

const servings = z.number().int().min(1).max(MAX_SERVINGS).optional();
const dayInput = z.string().describe('A date such as 2026-12-29, or "today" or "tomorrow"');
const mealInput = z.string().describe("The planned meal's id, from get_week");

/** When each recipe was last cooked, and what is planned. */
function datesIn({ shared, recorded }: Look, today: IsoDate, data: Data) {
	const { plan } = shared;
	const cooked = lastCooked([...recorded, ...cookedBefore(plan, today, data)]);
	return { cooked, planned: plan, today };
}

/** The tools for these recipes: which tags and cuisines can be asked for depends on them. */
function toolsFor(data: Data): Tool[] {
	const { tags, cuisines } = facets(data.recipes);
	return [
		tool({
			name: "get_week",
			title: "See the plan",
			description:
				"Shows the household's meal plan in menu.lock from today on: every planned meal with its day, servings, id and what is still to buy for it, and which of the next 7 days are free. It ends with the groceries that are for no day and still to buy, if there are any: they belong in the answer to what there is still to buy. Also says what day today is.",
			input: z.strictObject({}),
			annotations: READS,
			run: async (_, household, today) =>
				describeWeek((await household.look()).shared, today, data),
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
					.describe(
						'Ingredients the recipe must all have, in English, such as "chicken" or "leek"',
					),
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
				searchRecipes(search, datesIn(await household.look(), today, data), data),
		}),
		tool({
			name: "get_recipe",
			title: "Read a recipe",
			description:
				"Shows one recipe from menu.lock with all its ingredients, amounts and steps. The amounts are for the servings asked for.",
			input: z.strictObject({
				recipe: z.string().describe("The recipe's id, from search_recipes"),
				servings: servings.describe("For how many; the recipe's own number if absent"),
			}),
			annotations: READS,
			run: async ({ recipe, servings }, household, today) =>
				showRecipe(recipe, servings, datesIn(await household.look(), today, data), data),
		}),
		tool({
			name: "add_meals",
			title: "Add meals to the plan",
			description:
				"Adds recipes to days of the household's meal plan in menu.lock; everyone in the household sees it at once, and the grocery list follows. For meals the person named, add them straight away and say what was added. For meals you chose, suggest them first and add them when the person agrees. A recipe goes on a day only once: for more of it, raise the servings with update_meal. If one meal can't be added, none is.",
			input: z.strictObject({
				meals: z
					.array(
						z.strictObject({
							recipe: z.string().describe("The recipe's id, from search_recipes"),
							day: dayInput,
							servings: servings.describe("For how many; the recipe's own number if absent"),
						}),
					)
					.min(1)
					.max(50),
			}),
			annotations: ADDS,
			run: ({ meals }, household, today) => household.change({ do: "add", meals }, today),
		}),
		tool({
			name: "update_meal",
			title: "Move a meal or change its servings",
			description:
				"Gives a planned meal in menu.lock another day, other servings, or both. An extra on a day can only move.",
			input: z.strictObject({
				meal: mealInput,
				day: dayInput.optional(),
				servings: servings.describe("For how many from now on, not how many more"),
			}),
			annotations: CHANGES,
			run: (change, household, today) => household.change({ do: "update", ...change }, today),
		}),
		tool({
			name: "remove_meal",
			title: "Remove a meal from the plan",
			description:
				"Takes one planned meal, or an extra on a day, off the plan in menu.lock. One meal the person named, without ingredient changes: remove it straight away. Before removing more than one meal, also when asked to clear the plan, or a meal that get_week shows as changed, always ask first: say which meals would go, with their ingredient changes, and remove them only when the person agrees. Adding a recipe again doesn't bring its ingredient changes back.",
			input: z.strictObject({ meal: mealInput }),
			annotations: CHANGES,
			run: ({ meal }, household, today) => household.change({ do: "remove", meal }, today),
		}),
	];
}

/** The tools as an AI app is told about them. */
const listed = (tools: Tool[]) =>
	tools.map(({ run: _, input, ...about }) => ({ ...about, inputSchema: z.toJSONSchema(input) }));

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
	caller: Caller,
	shared: Data,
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
			return { result: { tools: listed(toolsFor(await dataOf(caller, shared))) } };
		case "tools/call":
			return call(params, caller, await dataOf(caller, shared), today);
		default:
			return failed(-32601, "Method not found");
	}
}

/** The recipes a caller can use: the shared ones, with their household's own over them. */
async function dataOf(caller: Caller, shared: Data): Promise<Data> {
	if ("refused" in caller) return shared;
	try {
		return withOwn(shared, await caller.household.recipes()).data;
	} catch (error) {
		// For some minutes after a deploy the household may still run the code before this one.
		console.error("No own recipes", error);
		return shared;
	}
}

/** Runs a tool. A mistake in what it was given is an answer too: one the AI app can act on. */
async function call(
	params: Record<string, unknown>,
	caller: Caller,
	data: Data,
	today: IsoDate,
): Promise<Reply> {
	const wanted = toolsFor(data).find(({ name }) => name === params.name);
	if (!wanted) return failed(-32602, "Unknown tool");
	const input = wanted.input.safeParse(params.arguments ?? {});
	const answer: Answer =
		"refused" in caller
			? { text: caller.refused, failed: true }
			: input.success
				? await wanted.run(input.data, caller.household, today)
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

/**
 * Answers one MCP request about the `shared` recipes and the caller's own, at `now` (ms). Someone who isn't on
 * the list can connect too: an AI app shows a tool's answer, but calls a refused connection broken.
 */
export async function handleMcp(
	request: Request,
	caller: Caller,
	shared: Data,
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
	return json(await reply(method, params, caller, shared, today), id);
}
