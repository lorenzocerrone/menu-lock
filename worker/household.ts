/**
 * The household: one Durable Object that holds the plan, the extras and the
 * ticks, applies the changes phones send, one batch at a time, and tells every
 * connected phone. What a change means is in src/lib; this only stores and sends.
 */
import { DurableObject } from "cloudflare:workers";
import { DATA } from "../src/dataset";
import type { Shared } from "../src/lib/edits";
import { applyBatch, batchSchema, phoneDay, type ServerMessage } from "../src/lib/household";
import { EMPTY_PLAN } from "../src/lib/plan";
import { NO_TICKS } from "../src/lib/ticks";
import type { Env } from "./handle";

/** Far more than any plan; a stored row may be 2 MB. */
const MAX_STATE = 1_000_000;
/** How long a batch is remembered, so that sending it again does nothing. */
const REMEMBER_MS = 90 * 24 * 60 * 60_000;

type Stored = { rev: number; shared: Shared };

export class Household extends DurableObject<Env> {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		// `shape` is for reading old rows, should the state ever change shape.
		ctx.storage.sql.exec(`
			CREATE TABLE IF NOT EXISTS state (
				id INTEGER PRIMARY KEY CHECK (id = 1),
				shape INTEGER NOT NULL,
				rev INTEGER NOT NULL,
				json TEXT NOT NULL
			);
			CREATE TABLE IF NOT EXISTS batches (id TEXT PRIMARY KEY, at INTEGER NOT NULL);
		`);
		// Answered without waking this object, so an open phone costs nothing.
		ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
	}

	override async fetch(request: Request): Promise<Response> {
		if (request.headers.get("Upgrade") !== "websocket")
			return Response.json(this.message(), { headers: { "Cache-Control": "no-store" } });
		const { 0: phone, 1: server } = new WebSocketPair();
		this.ctx.acceptWebSocket(server);
		server.send(JSON.stringify(this.message()));
		return new Response(null, { status: 101, webSocket: phone });
	}

	override async webSocketMessage(phone: WebSocket, raw: string | ArrayBuffer): Promise<void> {
		const sent = parse(raw);
		const batch = batchSchema.safeParse(sent);
		if (!batch.success) {
			// Say which one, so the phone doesn't send it for ever.
			const id = typeof sent === "object" && sent && "id" in sent ? String(sent.id) : "";
			return this.refuse(phone, id);
		}
		const { id, first } = batch.data;

		const now = Date.now();
		const { sql } = this.ctx.storage;
		const { rev, shared } = this.read();
		const seen = sql.exec("SELECT 1 FROM batches WHERE id = ?", id).toArray().length > 0;
		if (seen || (first && rev > 0)) {
			phone.send(JSON.stringify(this.message(id)));
			return;
		}

		const today = phoneDay(batch.data.today, new Date(now).toISOString().slice(0, 10));
		const json = JSON.stringify(applyBatch(shared, batch.data, today, DATA));
		if (json.length > MAX_STATE) return this.refuse(phone, id);

		this.ctx.storage.transactionSync(() => {
			sql.exec(
				"INSERT OR REPLACE INTO state (id, shape, rev, json) VALUES (1, 1, ?, ?)",
				rev + 1,
				json,
			);
			sql.exec("INSERT INTO batches (id, at) VALUES (?, ?)", id, now);
			sql.exec("DELETE FROM batches WHERE at < ?", now - REMEMBER_MS);
		});

		// The sender's copy says `done` with the same state that has its change in it.
		const message = JSON.stringify(this.message(id));
		for (const socket of this.ctx.getWebSockets()) {
			try {
				socket.send(message);
			} catch {
				// Closing: it gets the state when it connects again.
			}
		}
	}

	private refuse(phone: WebSocket, id: string): void {
		phone.send(JSON.stringify({ type: "refused", id } satisfies ServerMessage));
	}

	private read(): Stored {
		const [row] = this.ctx.storage.sql
			.exec<{ rev: number; json: string }>("SELECT rev, json FROM state")
			.toArray();
		return row
			? { rev: row.rev, shared: JSON.parse(row.json) }
			: { rev: 0, shared: { plan: EMPTY_PLAN, ticks: NO_TICKS } };
	}

	private message(done?: string): ServerMessage {
		const { rev, shared } = this.read();
		const { plan, ticks } = shared;
		return { type: "state", rev, plan, ticks, ...(done === undefined ? {} : { done }) };
	}
}

function parse(raw: string | ArrayBuffer): unknown {
	if (typeof raw !== "string") return null;
	try {
		return JSON.parse(raw);
	} catch {
		return null;
	}
}
