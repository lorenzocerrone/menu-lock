/** What the server's tests share: the server run as Cloudflare runs it but on this machine, and what asks it. */
import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Edit } from "../../src/lib/edits";
import type { ServerMessage } from "../../src/lib/household";

export const today = new Date().toISOString().slice(0, 10);

/** A server with its data in a folder of its own. Each test file needs another port. */
export function localServer(port: number) {
	const http = `http://localhost:${port}`;
	const data = mkdtempSync(join(tmpdir(), "menu-lock-server-"));
	let server: ChildProcess | undefined;

	/** With `vars`, over the made-up person and list that `npm run dev:server` has. */
	async function start(vars: Record<string, string> = {}): Promise<void> {
		// Two that start together would both take the usual inspector port, and one would give up.
		const ports = `--port ${port} --inspector-port ${port + 1000}`;
		const args = `run dev:server -- ${ports} --persist-to ${data}`.split(" ");
		for (const [name, value] of Object.entries(vars)) args.push("--var", `${name}:${value}`);
		server = spawn("npm", args, { stdio: "ignore", detached: true });
		for (let i = 0; i < 200; i++) {
			const up = await fetch(`${http}/api/me`).catch(() => null);
			if (up?.ok || up?.status === 403) return;
			await new Promise((done) => setTimeout(done, 250));
		}
		throw new Error("the server did not start; try `npm run dev:server`");
	}
	async function stop(): Promise<void> {
		const group = server?.pid;
		if (!group) return;
		try {
			process.kill(-group, "SIGTERM"); // npm, wrangler and the runtime
			// npm goes first; the runtime holds the data until it is gone too.
			for (let i = 0; i < 200; i++) {
				await new Promise((done) => setTimeout(done, 50));
				process.kill(-group, 0);
			}
		} catch {
			return; // none of them is left
		}
		throw new Error("the server did not stop");
	}
	async function remove(): Promise<void> {
		await stop();
		rmSync(data, { recursive: true, force: true });
	}
	return { http, data, start, stop, remove };
}

const open = new Set<WebSocket>();
export function closePhones(): void {
	for (const socket of open) socket.close();
	open.clear();
}

/** A phone: what it sends, and what it is told, in order. */
export async function connect(http: string, query = "", headers: Record<string, string> = {}) {
	const inbox: unknown[] = [];
	const waiting: ((message: unknown) => void)[] = [];
	// Node's WebSocket takes headers, unlike a browser's.
	const socket = new WebSocket(`${http.replace("http", "ws")}/api/household${query}`, {
		headers: { Origin: http, ...headers },
	} as never);
	open.add(socket);
	socket.onmessage = ({ data }) => {
		const message = data === "pong" ? data : JSON.parse(data);
		const next = waiting.shift();
		if (next) next(message);
		else inbox.push(message);
	};
	await new Promise((done, failed) => {
		socket.onopen = done;
		socket.onerror = () => failed(new Error("refused"));
	});
	const next = <T = Extract<ServerMessage, { type: "state" }>>() =>
		new Promise<T>((done) => {
			if (inbox.length > 0) done(inbox.shift() as T);
			else waiting.push(done as (message: unknown) => void);
		});
	const send = (id: string, ...edits: Edit[]) => socket.send(JSON.stringify({ id, today, edits }));
	return { next, send, raw: (text: string) => socket.send(text) };
}

/** What an AI app is told when it uses a tool. */
export async function callTool(
	http: string,
	name: string,
	args: object = {},
	headers: Record<string, string> = {},
): Promise<string> {
	const response = await fetch(`${http}/api/mcp`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
			...headers,
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: { name, arguments: args },
		}),
	});
	const { result } = (await response.json()) as { result: { content: [{ text: string }] } };
	return result.content[0].text;
}

/** Puts something on the grocery list. */
export const add = (id: string): Edit => ({
	do: "addExtra",
	id,
	item: { kind: "custom", name: id, quantity: null },
});
export const extras = (state: { plan: { extras: { id: string }[] } }) =>
	state.plan.extras.map((e) => e.id);
