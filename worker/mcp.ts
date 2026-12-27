/**
 * What an AI app (Claude, or another that speaks MCP) can do here
 * (docs/ROADMAP.md, step B). For now one harmless tool, to try the connection:
 * it says who is signed in. The login is Cloudflare Access's, which acts as the
 * OAuth server; by the time a request gets here, handle.ts knows whose it is.
 *
 * MCP is JSON-RPC over POST. A server that only offers tools and keeps no
 * session needs few messages, so there is no library:
 * https://modelcontextprotocol.io/specification/2025-11-25/basic/transports
 */
import { z } from "zod";

/**
 * The versions spoken, newest first. A newer client that finds neither gets a
 * plain 400 and falls back to `initialize`, which settles on one of these.
 */
const VERSIONS = ["2025-11-25", "2025-06-18"];

/** Web pages that may call this; Claude itself calls from its servers. */
const ORIGINS = ["https://claude.ai", "https://claude.com"];

const TOOLS = [
	{
		name: "who_am_i",
		title: "Who am I",
		description: "Says which person is signed in to menu.lock, the household's meal planner.",
		inputSchema: { type: "object", additionalProperties: false },
		annotations: { readOnlyHint: true, openWorldHint: false },
	},
];

const messageSchema = z.object({
	jsonrpc: z.literal("2.0"),
	id: z.union([z.string(), z.number()]).optional(),
	/** Absent in an answer to something the server asked, and it never asks. */
	method: z.string().optional(),
	params: z.record(z.string(), z.unknown()).optional(),
});

type Reply = { result: unknown } | { error: { code: number; message: string } };
const failed = (code: number, message: string): Reply => ({ error: { code, message } });

function reply(method: string, params: Record<string, unknown>, email: string): Reply {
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
			return { result: { tools: TOOLS } };
		case "tools/call":
			return params.name === "who_am_i"
				? { result: { content: [{ type: "text", text: `Signed in to menu.lock as ${email}.` }] } }
				: failed(-32602, "Unknown tool");
		default:
			return failed(-32601, "Method not found");
	}
}

const json = (body: Reply, id: string | number | null, status = 200) =>
	Response.json(
		{ jsonrpc: "2.0", id, ...body },
		{ status, headers: { "Cache-Control": "no-store" } },
	);

/** Answers one MCP request from the person signed in as `email`. */
export async function handleMcp(request: Request, email: string): Promise<Response> {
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
	return json(reply(method, params, email), id);
}
