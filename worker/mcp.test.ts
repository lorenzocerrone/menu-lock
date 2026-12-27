import { describe, expect, it } from "vitest";
import { handleMcp } from "./mcp";

const JSON_TYPE = { "Content-Type": "application/json" };

/** The status and the answer to what an AI app sends. */
async function send(body: unknown, headers: Record<string, string> = {}, method = "POST") {
	const request = new Request("https://menu-lock.example/api/mcp", { method });
	// `Origin` can't be set on a browser-like Request, and is read back here.
	Object.defineProperty(request, "headers", { value: new Headers({ ...JSON_TYPE, ...headers }) });
	const text = typeof body === "string" ? body : JSON.stringify(body);
	Object.defineProperty(request, "json", { value: async () => JSON.parse(text) });
	const response = await handleMcp(request, "ada@example.com");
	const answer = await response.text();
	return { status: response.status, answer: answer.startsWith("{") ? JSON.parse(answer) : answer };
}
const ask = (method: string, params?: object) => ({ jsonrpc: "2.0", id: 7, method, params });

describe("the MCP address", () => {
	it("introduces itself, in the version asked for when it speaks it", async () => {
		const hello = async (protocolVersion: string) =>
			(await send(ask("initialize", { protocolVersion }))).answer;
		expect(await hello("2025-06-18")).toMatchObject({
			jsonrpc: "2.0",
			id: 7,
			result: { protocolVersion: "2025-06-18", serverInfo: { name: "menu.lock" } },
		});
		expect((await hello("2099-01-01")).result.protocolVersion).toBe("2025-11-25");
		const ready = { jsonrpc: "2.0", method: "notifications/initialized" };
		expect(await send(ready)).toEqual({ status: 202, answer: "" });
	});

	it("has one tool, which says who is signed in", async () => {
		const { answer } = await send(ask("tools/list"));
		expect(answer.result.tools.map((tool: { name: string }) => tool.name)).toEqual(["who_am_i"]);
		const call = await send(ask("tools/call", { name: "who_am_i", arguments: {} }));
		expect(call.answer.result.content).toEqual([
			{ type: "text", text: "Signed in to menu.lock as ada@example.com." },
		]);
	});

	it("says so when it can't do what is asked", async () => {
		const code = async (body: unknown) => (await send(body)).answer.error.code;
		expect(await code(ask("tools/call", { name: "delete_everything" }))).toBe(-32602);
		expect(await code(ask("resources/list"))).toBe(-32601);
		expect(await code([ask("ping")])).toBe(-32600);
		expect(await code("not json")).toBe(-32700);
	});

	it("takes only JSON, sent by POST, in a version it speaks, and not from another site", async () => {
		const status = async (headers: Record<string, string>, method?: string) =>
			(await send(ask("ping"), headers, method)).status;
		expect(await status({ "MCP-Protocol-Version": "2025-11-25" })).toBe(200);
		expect(await status({ Origin: "https://claude.ai" })).toBe(200);
		expect(await status({ Origin: "https://menu-lock.example" })).toBe(200);
		expect(await status({ Origin: "https://evil.example" })).toBe(403);
		expect(await status({ "Content-Type": "text/plain" })).toBe(415);
		expect(await status({ "MCP-Protocol-Version": "2026-07-28" })).toBe(400);
		expect(await status({}, "GET")).toBe(405);
	});
});
