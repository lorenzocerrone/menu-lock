/**
 * The household: one Durable Object that holds the plan, the extras and the
 * ticks, applies the changes phones send, one batch at a time, and tells every
 * connected phone. It also keeps every purchase and every meal cooked. What a
 * change means is in src/lib; this only stores and sends.
 */
import { DurableObject } from "cloudflare:workers";
import { DATA } from "../src/dataset";
import type { Answer } from "../src/lib/assistant";
import type { Data } from "../src/lib/data";
import { type IsoDate, isoDateIn } from "../src/lib/dates";
import type { Shared } from "../src/lib/edits";
import { type CookedMeal, cookedBefore } from "../src/lib/history";
import {
	applyBatch,
	batchSchema,
	notLater,
	passed,
	phoneDay,
	RECIPES,
	type ServerMessage,
	type WaitingBatch,
	withoutTickedExtras,
} from "../src/lib/household";
import { type Change, NO_OWN, type Own, type OwnRecipe, withOwn } from "../src/lib/own";
import { isListed, nameOf, type People, readPeople } from "../src/lib/people";
import { EMPTY_PLAN } from "../src/lib/plan";
import { NOTHING_SHARED, planChange, type Wanted } from "../src/lib/planning";
import { NO_PURCHASES, type Purchase } from "../src/lib/purchases";
import { planVersion, type RecipeWish, type Version } from "../src/lib/recipeChanges";
import { NO_TICKS } from "../src/lib/ticks";
import { newId } from "../src/state/newId";
import { CHANGES, type Env, HISTORY, PERSON, PURCHASES } from "./handle";
import { type Look, TIME_ZONE } from "./mcp";

/** Far more than any plan; a stored row may be 2 MB. */
const MAX_STATE = 1_000_000;
/** How long a batch is remembered, so that sending it again does nothing. */
const REMEMBER_MS = 90 * 24 * 60 * 60_000;

/** 2: with today's purchases, and extras leave when they are bought. */
const SHAPE = 2;

/** Goes up when what is sent of a recipe changes, so that every phone gets them again. */
const RECIPES_SHAPE = 2;

/** What is kept with a connection: whose phone it is. */
type Attached = { person: string };
type Stored = { rev: number; shared: Shared };

export class Household extends DurableObject<Env> {
	private readonly people: People;
	/** Its own recipes and ingredients, and all there are with them: what its plan is about. */
	private own: Own = NO_OWN;
	private data: Data = DATA;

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
			CREATE TABLE IF NOT EXISTS purchases (id TEXT PRIMARY KEY, date TEXT NOT NULL, json TEXT NOT NULL);
			CREATE TABLE IF NOT EXISTS meals (id TEXT PRIMARY KEY, date TEXT NOT NULL, json TEXT NOT NULL);
			-- Every version of the household's own recipes; only ever added to. No json: the shared recipe.
			CREATE TABLE IF NOT EXISTS recipe_versions (
				id TEXT NOT NULL,
				version INTEGER NOT NULL,
				at INTEGER NOT NULL,
				person TEXT NOT NULL,
				what TEXT NOT NULL,
				hidden INTEGER NOT NULL,
				json TEXT,
				PRIMARY KEY (id, version)
			);
			CREATE TABLE IF NOT EXISTS ingredients (key TEXT PRIMARY KEY, at INTEGER NOT NULL, person TEXT NOT NULL, json TEXT NOT NULL);
		`);
		this.people = readPeople(env.PEOPLE);
		this.readRecipes();
		// Answered without waking this object, so an open phone costs nothing.
		ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));

		// A phone stays connected while this object sleeps, also when the list of people
		// changes meanwhile. So each time it wakes, before it sends or takes anything, it
		// closes the phones of any person who is gone, and any from before connections had one. A
		// phone connects again by itself, is checked at the door, and sends again.
		for (const phone of ctx.getWebSockets())
			if (!this.knows(phone)) phone.close(4003, "Connect again");
	}

	override async fetch(request: Request): Promise<Response> {
		if (request.headers.get("Upgrade") !== "websocket") {
			const { pathname, searchParams } = new URL(request.url);
			const body =
				pathname === PURCHASES
					? this.purchases()
					: pathname === HISTORY
						? this.history()
						: pathname === CHANGES
							? { changes: this.changes(searchParams.get("id") ?? "") }
							: { ...this.message(), ...this.unless("") };
			return Response.json(body, { headers: { "Cache-Control": "no-store" } });
		}
		const { 0: phone, 1: server } = new WebSocketPair();
		this.ctx.acceptWebSocket(server);
		const person = request.headers.get(PERSON) ?? "";
		server.serializeAttachment({ person } satisfies Attached);
		const has = new URL(request.url).searchParams.get(RECIPES) ?? "";
		server.send(JSON.stringify({ ...this.message(), ...this.unless(has) }));
		return new Response(null, { status: 101, webSocket: phone });
	}

	override async webSocketMessage(phone: WebSocket, raw: string | ArrayBuffer): Promise<void> {
		if (!this.knows(phone)) return; // closed when this object woke up for this message
		const sent = parse(raw);
		const batch = batchSchema.safeParse(sent);
		if (!batch.success) {
			// Say which one, so the phone doesn't send it for ever.
			const id = typeof sent === "object" && sent && "id" in sent ? String(sent.id) : "";
			return this.refuse(phone, id);
		}
		const { id, first } = batch.data;

		const { rev } = this.read();
		const seen =
			this.ctx.storage.sql.exec("SELECT 1 FROM batches WHERE id = ?", id).toArray().length > 0;
		if (seen || (first && rev > 0)) {
			phone.send(JSON.stringify(this.message(id)));
			return;
		}

		const today = phoneDay(batch.data.today, utcDate(Date.now()));
		if (!this.apply({ id, edits: batch.data.edits }, today)) this.refuse(phone, id);
	}

	/** What a tool for AI apps changes (mcp.ts): decided and done in one step, so nothing comes between. */
	change(wanted: Wanted, today: IsoDate): Answer {
		const { rev, shared } = this.read();
		if (rev === 0) return NOTHING_SHARED;
		const { edits, ...answer } = planChange(wanted, shared, today, this.data, newId);
		if (edits.length > 0 && !this.apply({ id: newId(), edits }, today))
			return { text: "Nothing was changed: the plan is full.", failed: true };
		return answer;
	}

	/**
	 * What a tool for AI apps changes in a recipe, for good (mcp.ts). The version, and what goes with
	 * it on the plan, are saved together or not at all, and sent together.
	 */
	changeRecipe(wish: RecipeWish, person: string, today: IsoDate): Answer {
		const { data } = this;
		const { plan } = this.read().shared;
		const versionsOf = (id: string) => this.versions(id);
		const planned = planVersion(wish, {
			shared: DATA,
			data,
			versionsOf,
			plan,
			today,
			ending,
		});
		const { save, edits, ...answer } = planned;
		if (!save) return answer;
		const { sql } = this.ctx.storage;
		try {
			this.ctx.storage.transactionSync(() => {
				sql.exec(
					"INSERT INTO recipe_versions (id, version, at, person, what, hidden, json) VALUES (?, ?, ?, ?, ?, ?, ?)",
					save.id,
					save.version,
					Date.now(),
					person,
					save.what,
					save.hidden ? 1 : 0,
					save.recipe === null ? null : JSON.stringify(save.recipe),
				);
				for (const [key, entry] of Object.entries(save.ingredients))
					sql.exec(
						"INSERT INTO ingredients (key, at, person, json) VALUES (?, ?, ?, ?)",
						key,
						Date.now(),
						person,
						JSON.stringify(entry),
					);
				this.readRecipes();
				if (edits.length > 0 && !this.store({ id: newId(), edits }, today))
					throw new Error("the plan is full");
			});
		} catch (error) {
			this.readRecipes(); // as they were
			throw error;
		}
		this.tell({ ...this.message(), recipes: this.own });
		return answer;
	}

	/** The stored versions of a recipe, oldest first. */
	versions(id: string): Version[] {
		return this.ctx.storage.sql
			.exec<{
				version: number;
				at: number;
				person: string;
				what: string;
				hidden: number;
				json: string | null;
			}>(
				"SELECT version, at, person, what, hidden, json FROM recipe_versions WHERE id = ? ORDER BY version",
				id,
			)
			.toArray()
			.map(({ version, at, person, what, hidden, json }) => ({
				version,
				date: isoDateIn(new Date(at), TIME_ZONE),
				by: nameOf(person, this.people),
				what,
				hidden: hidden !== 0,
				recipe: readJson(json),
			}));
	}

	/** What was changed in a recipe, for its page in the app: not the recipes themselves. */
	private changes(id: string): Change[] {
		return this.versions(id).map(({ version, date, by, what }) => ({ version, date, by, what }));
	}

	/** Stores a new batch and tells every phone; `false` when that would be too much to store. */
	private apply(batch: WaitingBatch, today: IsoDate): boolean {
		if (!this.store(batch, today)) return false;
		// The sender's copy says `done` with the same state that has its change in it.
		this.tell(this.message(batch.id));
		return true;
	}

	/** Stores a new batch, but tells no one. */
	private store(batch: WaitingBatch, today: IsoDate): boolean {
		const { id } = batch;
		const now = Date.now();
		const { sql } = this.ctx.storage;
		const { rev, shared } = this.read();
		const edits = notLater(batch.edits, today);
		const json = JSON.stringify(applyBatch(shared, { id, edits }, today, this.data));
		const cooked = passed(shared, { id, edits }, today, this.data);
		if (json.length > MAX_STATE) return false;

		this.ctx.storage.transactionSync(() => {
			sql.exec(
				"INSERT OR REPLACE INTO state (id, shape, rev, json) VALUES (1, ?, ?, ?)",
				SHAPE,
				rev + 1,
				json,
			);
			for (const meal of cooked)
				sql.exec(
					"INSERT OR IGNORE INTO meals (id, date, json) VALUES (?, ?, ?)",
					meal.id,
					meal.date,
					JSON.stringify(meal),
				);
			for (const edit of edits) {
				if (edit.do === "buy")
					sql.exec(
						"INSERT OR IGNORE INTO purchases (id, date, json) VALUES (?, ?, ?)",
						edit.purchase.id,
						edit.purchase.date,
						JSON.stringify(edit.purchase),
					);
				if (edit.do === "unbuy")
					for (const id of edit.ids) sql.exec("DELETE FROM purchases WHERE id = ?", id);
			}
			sql.exec("INSERT INTO batches (id, at) VALUES (?, ?)", id, now);
			sql.exec("DELETE FROM batches WHERE at < ?", now - REMEMBER_MS);
		});
		return true;
	}

	/** Sends a message to every phone. */
	private tell(message: ServerMessage): void {
		const text = JSON.stringify(message);
		for (const socket of this.ctx.getWebSockets()) {
			try {
				socket.send(text);
			} catch {
				// Closing: it gets the state when it connects again.
			}
		}
	}

	/** Whether the person whose phone this is is on the list. */
	private knows(phone: WebSocket): boolean {
		return isListed((phone.deserializeAttachment() as Attached | null)?.person, this.people);
	}

	private refuse(phone: WebSocket, id: string): void {
		phone.send(JSON.stringify({ type: "refused", id } satisfies ServerMessage));
	}

	private read(): Stored {
		const [row] = this.ctx.storage.sql
			.exec<{ shape: number; rev: number; json: string }>("SELECT shape, rev, json FROM state")
			.toArray();
		if (!row)
			return { rev: 0, shared: { plan: EMPTY_PLAN, ticks: NO_TICKS, purchases: NO_PURCHASES } };
		const shared = { purchases: NO_PURCHASES, ...JSON.parse(row.json) } as Shared;
		const { rev } = row;
		if (row.shape >= SHAPE) return { rev, shared };
		// The day before, so no phone's own day is dropped early.
		const day = utcDate(Date.now() - 24 * 60 * 60_000);
		return { rev, shared: withoutTickedExtras(shared, day, this.data) };
	}

	/** Reads the household's own recipes: when it wakes, and when one changes. */
	private readRecipes(): void {
		const { sql } = this.ctx.storage;
		const [newest] = sql
			.exec<{ n: number; at: number }>(
				"SELECT rowid AS n, at FROM recipe_versions ORDER BY rowid DESC LIMIT 1",
			)
			.toArray();
		if (!newest) {
			this.own = NO_OWN;
			this.data = DATA;
			return;
		}
		// SQLite takes the other columns from the row that has the MAX.
		const rows = sql
			.exec<{
				id: string;
				version: number;
				at: number;
				person: string;
				hidden: number;
				json: string | null;
			}>(
				"SELECT id, MAX(version) AS version, at, person, hidden, json FROM recipe_versions GROUP BY id",
			)
			.toArray();
		const entries = sql
			.exec<{ key: string; json: string }>("SELECT key, json FROM ingredients")
			.toArray();
		const recipes = rows.map(
			({ id, version, at, person, hidden, json }): OwnRecipe => ({
				id,
				version,
				hidden: hidden !== 0,
				recipe: readJson(json),
				date: isoDateIn(new Date(at), TIME_ZONE),
				by: nameOf(person, this.people),
			}),
		);
		this.own = {
			// With the time too: a database put back to an earlier day counts the same numbers again.
			// And with the names, which are in the list of people and can change by themselves.
			rev: `${RECIPES_SHAPE}.${newest.n}.${newest.at}.${sumOf(recipes.map(({ by }) => by).join())}`,
			recipes,
			ingredients: Object.fromEntries(entries.map(({ key, json }) => [key, readJson(json)])),
		};
		const { data, problems } = withOwn(DATA, this.own);
		this.data = data;
		if (problems.length > 0) console.error(`Own recipes left out: ${problems.join("; ")}`);
	}

	/** Its own recipes for a message, unless they are the ones someone `has`. */
	private unless(has: string): { recipes?: Own } {
		return this.own.rev === has ? {} : { recipes: this.own };
	}

	/** Its own recipes, for the tools for AI apps (mcp.ts). */
	recipes(): Own {
		return this.own;
	}

	/** What the tools for AI apps go by (mcp.ts). */
	look(): Look {
		return { shared: this.read().shared, recorded: this.recorded() };
	}

	/** Every purchase, oldest first. */
	private purchases(): Purchase[] {
		return this.ctx.storage.sql
			.exec<{ json: string }>("SELECT json FROM purchases ORDER BY date, rowid")
			.toArray()
			.map(({ json }) => JSON.parse(json));
	}

	/** Every meal cooked, oldest first: the records, then the past days the plan still has. */
	private history(): CookedMeal[] {
		const { plan } = this.read().shared;
		return [...this.recorded(), ...cookedBefore(plan, utcDate(Date.now()), this.data)];
	}

	/** The meals that are no longer in the plan, oldest first. */
	private recorded(): CookedMeal[] {
		return this.ctx.storage.sql
			.exec<{ json: string }>("SELECT json FROM meals ORDER BY date, rowid")
			.toArray()
			.map(({ json }) => JSON.parse(json));
	}

	private message(done?: string): Extract<ServerMessage, { type: "state" }> {
		const { rev, shared } = this.read();
		return { type: "state", rev, ...shared, ...(done === undefined ? {} : { done }) };
	}
}

/** For the id of something new: four of 36 letters and digits. */
const ending = () =>
	Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => (n % 36).toString(36)).join("");

/** A short number that is another one when the text is. */
const sumOf = (text: string) =>
	[...text].reduce((sum, c) => (sum * 31 + (c.codePointAt(0) ?? 0)) >>> 0, 0).toString(36);

const utcDate = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Text that isn't JSON stays text, which is no recipe and is reported. */
const readJson = (json: string | null): unknown => (json === null ? null : (parse(json) ?? json));

function parse(raw: string | ArrayBuffer): unknown {
	if (typeof raw !== "string") return null;
	try {
		return JSON.parse(raw);
	} catch {
		return null;
	}
}
