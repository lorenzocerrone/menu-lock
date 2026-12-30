/**
 * The household: one Durable Object that holds the plan, the extras and the
 * ticks, applies the changes phones send, one batch at a time, and tells every
 * connected phone. It also keeps every purchase and every meal cooked. What a
 * change means is in src/lib; this only stores and sends.
 */
import { DurableObject } from "cloudflare:workers";
import { DATA } from "../src/dataset";
import type { Answer } from "../src/lib/assistant";
import { type CookingWish, planCooking } from "../src/lib/cookingTools";
import type { Data } from "../src/lib/data";
import { type IsoDate, isoDateIn } from "../src/lib/dates";
import { cookingSchema, purchaseSchema, type Shared } from "../src/lib/edits";
import { STOPPED, STOPPED_ANSWER } from "../src/lib/format";
import type { Hearts } from "../src/lib/hearts";
import {
	type CookedMeal,
	type CookedOn,
	cookedBefore,
	cookedSchema,
	lastCooked,
} from "../src/lib/history";
import {
	applyBatch,
	batchSchema,
	type Erase,
	notLater,
	passed,
	phoneDay,
	RECIPES,
	type ServerMessage,
	signedBy,
	type WaitingBatch,
	withoutTickedExtras,
} from "../src/lib/household";
import { type Change, NO_OWN, type Own, type OwnRecipe, withOwn } from "../src/lib/own";
import {
	HOME,
	householdOf,
	isMember,
	nameOf,
	namesOf,
	type People,
	readPeople,
} from "../src/lib/people";
import { dropBefore, EMPTY_PLAN } from "../src/lib/plan";
import { NOTHING_SHARED, type Planned, planChange, type Wanted } from "../src/lib/planning";
import { NO_PURCHASES, type Purchase } from "../src/lib/purchases";
import { type ReadShared, readRows, readShared } from "../src/lib/readShared";
import { planVersion, type RecipeWish, type Version } from "../src/lib/recipeChanges";
import { NO_TICKS } from "../src/lib/ticks";
import { newId } from "../src/state/newId";
import { CHANGES, type Env, HISTORY, HOUSEHOLD, PERSON, PURCHASES } from "./handle";
import type { Look, Stopped } from "./mcp";

/** Far more than any plan; a stored row may be 2 MB. */
const MAX_STATE = 1_000_000;
const DAY_MS = 24 * 60 * 60_000;
/** How long a batch is remembered, so that sending it again does nothing. */
const REMEMBER_MS = 90 * DAY_MS;
/** How long a state that couldn't all be read is kept as it was, and how long Claude tells of it. */
const KEEP_ASIDE_MS = 90 * DAY_MS;
const TELL_MS = 14 * DAY_MS;

/**
 * 2: with today's purchases, and extras leave when they are bought. Goes up only when this
 * version would read the new state wrongly or lose some of it: an older server then stops,
 * and with it the shared list. Something new in a table of its own doesn't need it.
 */
const SHAPE = 2;

/** Goes up when what is sent of a recipe changes, so that every phone gets them again. */
const RECIPES_SHAPE = 2;

/** What is kept with a connection: whose phone it is, and of which household; without one it is from before there were several. */
type Attached = { person: string; household?: string };
type Stored = ReadShared & { rev: number };

export class Household extends DurableObject<Env> {
	private readonly people: People;
	/** Which household this is: its id in the list of people. */
	private readonly id: string;
	/** Its own recipes and ingredients, and all there are with them: what its plan is about. */
	private own: Own = NO_OWN;
	private data: Data = DATA;
	/** When each recipe was last cooked, of the recorded meals; `null` until it is asked for again. */
	private cookedOn: CookedOn | null = null;
	/** Where the household is, for the day something was changed. */
	private readonly timeZone: string;
	/** What the log was told since this object woke up, so that it is told once. */
	private readonly reported = new Set<string>();

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		// `shape` says how to read the state, and that it is from a newer version than this.
		ctx.storage.sql.exec(`
			CREATE TABLE IF NOT EXISTS state (
				id INTEGER PRIMARY KEY CHECK (id = 1),
				shape INTEGER NOT NULL,
				rev INTEGER NOT NULL,
				json TEXT NOT NULL
			);
			CREATE TABLE IF NOT EXISTS batches (id TEXT PRIMARY KEY, at INTEGER NOT NULL);
			CREATE INDEX IF NOT EXISTS batches_at ON batches (at);
			-- States that couldn't all be read, as they were before a change replaced them, and what was left out.
			CREATE TABLE IF NOT EXISTS set_aside (
				at INTEGER NOT NULL,
				shape INTEGER NOT NULL,
				rev INTEGER NOT NULL,
				json TEXT NOT NULL,
				missing TEXT NOT NULL
			);
			CREATE TABLE IF NOT EXISTS purchases (id TEXT PRIMARY KEY, date TEXT NOT NULL, json TEXT NOT NULL);
			-- What is being cooked, if anything: apart from the plan, so that nothing in it can stop the plan.
			CREATE TABLE IF NOT EXISTS cooking (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL);
			-- Who likes which recipe: a row is a heart.
			CREATE TABLE IF NOT EXISTS hearts (recipe TEXT NOT NULL, person TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (recipe, person));
			CREATE TABLE IF NOT EXISTS meals (id TEXT PRIMARY KEY, date TEXT NOT NULL, json TEXT NOT NULL);
			-- When everything was erased, or the history, and by whom. The id tells a phone what it did before.
			CREATE TABLE IF NOT EXISTS erased (id TEXT PRIMARY KEY, at INTEGER NOT NULL, person TEXT NOT NULL, what TEXT NOT NULL);
			-- Every version of the household's own recipes; only ever added to, but for a reset. No json: the shared recipe.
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
		// Cloudflare doesn't promise the name when a message from a phone wakes this object: then the phone has it.
		this.id = ctx.id.name ?? attached(ctx.getWebSockets()[0])?.household ?? HOME;
		this.timeZone = householdOf(this.id, this.people).timeZone;
		this.readRecipes();
		// Answered without waking this object, so an open phone costs nothing.
		ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));

		// A phone stays connected while this object sleeps, also when the list of people
		// changes meanwhile. So each time it wakes, before it sends or takes anything, it
		// closes the phones of any person who is gone or in another household now, and any from before connections had one. A
		// phone connects again by itself, is checked at the door, and sends again.
		const stopped = this.read() === null;
		for (const phone of ctx.getWebSockets())
			if (stopped || !this.knows(phone)) phone.close(4003, "Connect again");
	}

	override async fetch(request: Request): Promise<Response> {
		const { pathname, searchParams } = new URL(request.url);
		const message = this.message();
		// A phone that isn't let in keeps its plan and its changes, whatever its version, and tries
		// again. An empty plan would take the place of its own.
		if (!message && pathname !== PURCHASES && pathname !== CHANGES)
			return Response.json(
				{ stopped: STOPPED },
				{ status: 503, headers: { "Cache-Control": "no-store" } },
			);
		if (request.headers.get("Upgrade") !== "websocket") {
			const body =
				pathname === PURCHASES
					? this.purchases()
					: pathname === HISTORY
						? this.history()
						: pathname === CHANGES
							? { changes: this.changes(searchParams.get("id") ?? "") }
							: { ...message, ...this.unless("") };
			return Response.json(body, { headers: { "Cache-Control": "no-store" } });
		}
		const { 0: phone, 1: server } = new WebSocketPair();
		this.ctx.acceptWebSocket(server);
		const person = request.headers.get(PERSON) ?? "";
		const household = request.headers.get(HOUSEHOLD) ?? this.id;
		server.serializeAttachment({ person, household } satisfies Attached);
		const has = searchParams.get(RECIPES) ?? "";
		const { id, name } = householdOf(this.id, this.people);
		const who = {
			household: { id, name },
			you: person,
			people: namesOf(this.id, this.people),
		};
		server.send(JSON.stringify({ ...message, ...who, ...this.unless(has) }));
		return new Response(null, { status: 101, webSocket: phone });
	}

	override async webSocketMessage(phone: WebSocket, raw: string | ArrayBuffer): Promise<void> {
		if (!this.knows(phone)) return; // closed when this object woke up for this message
		const stored = this.read();
		// Before looking at what was sent, and without an answer: a phone forgets a change that is
		// refused, but sends one again that it never heard about.
		if (!stored) return phone.close(4003, "Connect again");
		const sent = parse(raw);
		const batch = batchSchema.safeParse(sent);
		if (!batch.success) {
			// Say which one, so the phone doesn't send it for ever.
			const id = typeof sent === "object" && sent && "id" in sent ? String(sent.id) : "";
			return this.refuse(phone, id);
		}
		const { id, first, reset } = batch.data;

		const { rev } = stored;
		const last = this.lastReset();
		// Made before everything was erased. What it is told now makes the phone forget it, and say so.
		if (reset !== undefined && last !== undefined && reset !== last) {
			phone.send(JSON.stringify(this.message()));
			return;
		}
		const seen =
			this.ctx.storage.sql.exec("SELECT 1 FROM batches WHERE id = ?", id).toArray().length > 0;
		if (seen || (first && rev > 0)) {
			phone.send(JSON.stringify(this.message(id)));
			return;
		}

		const today = phoneDay(batch.data.today, utcDate(Date.now()));
		const { person } = attached(phone) as Attached; // it is known: see above
		const edits = signedBy(batch.data.edits, person);
		if (!this.apply({ id, edits }, today)) this.refuse(phone, id);
	}

	/** What a tool for AI apps changes (mcp.ts): decided and done in one step, so nothing comes between. */
	change(wanted: Wanted, today: IsoDate): Answer {
		return this.decide(today, (shared) => planChange(wanted, shared, today, this.data, newId));
	}

	/** The same for what is being cooked. */
	cook(wish: CookingWish, today: IsoDate): Answer {
		const at = { today, now: Date.now(), data: this.data };
		return this.decide(today, (shared) => planCooking(wish, shared, at, newId));
	}

	private decide(today: IsoDate, plan: (shared: Shared) => Planned): Answer {
		const stored = this.read();
		if (!stored) return { text: STOPPED_ANSWER, failed: true };
		const { rev, shared } = stored;
		if (rev === 0) return NOTHING_SHARED;
		const { edits, ...answer } = plan(shared);
		if (edits.length > 0 && !this.apply({ id: newId(), edits }, today))
			return { text: "Nothing was changed: the plan is full.", failed: true };
		return answer;
	}

	/** What a tool for AI apps changes in a recipe, for good (mcp.ts). */
	changeRecipe(wish: RecipeWish, person: string, today: IsoDate): Answer {
		return this.changeRecipes([wish], person, today);
	}

	/**
	 * Changes to recipes, each another one. The versions, and what goes with them on the plan, are
	 * saved together or not at all, and sent together.
	 */
	changeRecipes(wishes: readonly RecipeWish[], person: string, today: IsoDate): Answer {
		const stored = this.read();
		if (!stored) return { text: STOPPED_ANSWER, failed: true };
		const now = {
			shared: DATA,
			data: this.data,
			versionsOf: (id: string) => this.versions(id),
			plan: stored.shared.plan,
			today,
			ending,
		};
		const planned = wishes.map((wish) => planVersion(wish, now));
		const failed = planned.find((one) => one.failed);
		if (failed) return { text: failed.text, failed: true };
		const answer = { text: planned.map(({ text }) => text).join("\n") };
		const saves = planned.flatMap(({ save }) => save ?? []);
		const edits = planned.flatMap((one) => one.edits);
		if (saves.length === 0) return answer;
		const { sql } = this.ctx.storage;
		try {
			this.ctx.storage.transactionSync(() => {
				for (const save of saves) {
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
				}
				this.readRecipes();
				if (edits.length > 0 && !this.store({ id: newId(), edits }, today))
					throw new Error("the plan is full");
			});
		} catch (error) {
			this.readRecipes(); // as they were
			throw error;
		}
		const message = this.message();
		this.tell(message && { ...message, recipes: this.own });
		return answer;
	}

	/**
	 * Erases for everyone, for good: everything but the history, or only that. `false`, and nothing
	 * is erased, when what is stored can't be read.
	 */
	erase(what: Erase, person: string, today: IsoDate): boolean {
		const stored = this.read();
		if (!stored) return false;
		const { rev, shared, missing } = stored;
		const { sql } = this.ctx.storage;
		this.ctx.storage.transactionSync(() => {
			if (what === "everything") {
				// The last two weeks are only in the plan, and are named by recipes that go too.
				this.record(cookedBefore(shared.plan, today, this.data));
				// Empty, and not gone: while there is none, the next phone's plan is the household's.
				this.write(rev, JSON.stringify({ plan: EMPTY_PLAN, ticks: NO_TICKS, purchases: [] }), []);
				for (const table of ["cooking", "hearts", "recipe_versions", "ingredients", "set_aside"])
					sql.exec(`DELETE FROM ${table}`);
			} else {
				for (const table of ["meals", "purchases"]) sql.exec(`DELETE FROM ${table}`);
				this.cookedOn = null;
				const { cooking: _, hearts: __, ...rest } = shared;
				// The past days still in the plan count as history. What was bought today stays struck through.
				const plan = dropBefore(rest.plan, today);
				if (rev > 0) this.write(rev, JSON.stringify({ ...rest, plan }), missing);
			}
			sql.exec(
				"INSERT INTO erased (id, at, person, what) VALUES (?, ?, ?, ?)",
				newId(),
				Date.now(),
				person,
				what,
			);
		});
		this.readRecipes();
		const message = this.message();
		this.tell(message && (what === "everything" ? { ...message, recipes: this.own } : message));
		return true;
	}

	/** The id of the last time everything was erased, if it ever was. */
	private lastReset(): string | undefined {
		return this.ctx.storage.sql
			.exec<{ id: string }>(
				"SELECT id FROM erased WHERE what = 'everything' ORDER BY rowid DESC LIMIT 1",
			)
			.toArray()[0]?.id;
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
				date: isoDateIn(new Date(at), this.timeZone),
				by: nameOf(person, this.id, this.people),
				what,
				hidden: hidden !== 0,
				recipe: readJson(json),
			}));
	}

	/** What was changed in a recipe, for its page in the app: not the recipes themselves. */
	private changes(id: string): Change[] {
		return this.versions(id).map(({ version, date, by, what, hidden }) => ({
			version,
			date,
			by,
			what,
			...(hidden ? { hidden } : {}),
		}));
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
		const stored = this.read();
		if (!stored) throw new Error("the stored plan can't be read"); // whoever calls this has looked
		const { rev, shared, missing } = stored;
		const edits = notLater(batch.edits, today);
		const { cooking, hearts: _, ...rest } = applyBatch(shared, { id, edits }, today, this.data);
		const json = JSON.stringify(rest);
		const cooked = passed(shared, { id, edits }, today, this.data);
		if (json.length > MAX_STATE) return false;

		this.ctx.storage.transactionSync(() => {
			sql.exec("DELETE FROM set_aside WHERE at < ?", now - KEEP_ASIDE_MS);
			this.write(rev, json, missing);
			if (cooking)
				sql.exec(
					"INSERT OR REPLACE INTO cooking (id, json) VALUES (1, ?)",
					JSON.stringify(cooking),
				);
			else sql.exec("DELETE FROM cooking");
			this.record(cooked);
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
				if (edit.do === "heart" && edit.on)
					sql.exec(
						"INSERT OR IGNORE INTO hearts (recipe, person, at) VALUES (?, ?, ?)",
						edit.recipe,
						edit.person,
						now,
					);
				if (edit.do === "heart" && !edit.on)
					sql.exec("DELETE FROM hearts WHERE recipe = ? AND person = ?", edit.recipe, edit.person);
			}
			sql.exec("INSERT INTO batches (id, at) VALUES (?, ?)", id, now);
			sql.exec("DELETE FROM batches WHERE at < ?", now - REMEMBER_MS);
		});
		return true;
	}

	/** Puts a new state in the place of the one with `rev`, which is set aside if some of it was `missing`. */
	private write(rev: number, json: string, missing: readonly string[]): void {
		const { sql } = this.ctx.storage;
		if (missing.length > 0)
			sql.exec(
				"INSERT INTO set_aside (at, shape, rev, json, missing) SELECT ?, shape, rev, json, ? FROM state",
				Date.now(),
				JSON.stringify(missing),
			);
		sql.exec(
			"INSERT OR REPLACE INTO state (id, shape, rev, json) VALUES (1, ?, ?, ?)",
			SHAPE,
			rev + 1,
			json,
		);
	}

	/** Puts meals in the history; one that is there already stays as it is. */
	private record(cooked: readonly CookedMeal[]): void {
		if (cooked.length > 0) this.cookedOn = null;
		for (const meal of cooked)
			this.ctx.storage.sql.exec(
				"INSERT OR IGNORE INTO meals (id, date, json) VALUES (?, ?, ?)",
				meal.id,
				meal.date,
				JSON.stringify(meal),
			);
	}

	/** Sends a message to every phone. */
	private tell(message: ServerMessage | null): void {
		if (!message) return;
		const text = JSON.stringify(message);
		for (const socket of this.ctx.getWebSockets()) {
			try {
				socket.send(text);
			} catch {
				// Closing: it gets the state when it connects again.
			}
		}
	}

	/** Whether the person whose phone this is is in this household. */
	private knows(phone: WebSocket): boolean {
		return isMember(attached(phone)?.person, this.id, this.people);
	}

	private refuse(phone: WebSocket, id: string): void {
		phone.send(JSON.stringify({ type: "refused", id } satisfies ServerMessage));
	}

	/**
	 * What is stored. `null` when it is from a newer version than this, or can't be read at all:
	 * then nothing may be changed, or sent to a phone.
	 */
	private read(): Stored | null {
		const [row] = this.ctx.storage.sql
			.exec<{ shape: number; rev: number; json: string }>("SELECT shape, rev, json FROM state")
			.toArray();
		if (!row)
			return {
				rev: 0,
				shared: { plan: EMPTY_PLAN, ticks: NO_TICKS, purchases: NO_PURCHASES },
				missing: [],
			};
		const { rev, shape, json } = row;
		if (shape > SHAPE) {
			this.report(`Stopped: the stored plan has shape ${shape}, and this version knows ${SHAPE}`);
			return null;
		}
		const stored = readShared(json, this.data);
		if (!stored) {
			this.report("Stopped: the stored plan can't be read");
			return null;
		}
		const { missing } = stored;
		const shared = { ...stored.shared, ...this.cooking(), ...this.hearts() };
		if (missing.length > 0)
			this.report(
				`Left out of the stored plan: ${missing.length}. The next change puts the original in set_aside`,
			);
		if (shape === SHAPE) return { rev, shared, missing };
		// The day before, so no phone's own day is dropped early.
		const day = utcDate(Date.now() - DAY_MS);
		return { rev, shared: withoutTickedExtras(shared, day, this.data), missing };
	}

	/** What is being cooked. What can't be read counts as nothing: it is over in a day anyway. */
	private cooking(): Pick<Shared, "cooking"> {
		const [row] = this.ctx.storage.sql.exec<{ json: string }>("SELECT json FROM cooking").toArray();
		const read = cookingSchema.safeParse(row && parse(row.json));
		if (row && !read.success) this.report("What is being cooked can't be read");
		return read.success ? { cooking: read.data } : {};
	}

	/** Every heart, in the order a phone has them too (`withHeart`). */
	private hearts(): Pick<Shared, "hearts"> {
		const rows = this.ctx.storage.sql
			.exec<{ recipe: string; person: string }>(
				"SELECT recipe, person FROM hearts ORDER BY recipe, person",
			)
			.toArray();
		if (rows.length === 0) return {};
		const hearts: Record<string, Hearts[string]> = {};
		for (const { recipe, person } of rows) hearts[recipe] = [...(hearts[recipe] ?? []), person];
		return { hearts };
	}

	/** Tells the log, once. Without what anyone wrote: the original has that. */
	private report(problem: string): void {
		if (this.reported.has(problem)) return;
		this.reported.add(problem);
		console.error(problem);
	}

	/** Why phones get nothing now, or `null` when they do. */
	stopped(): string | null {
		return this.read() ? null : STOPPED;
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
				date: isoDateIn(new Date(at), this.timeZone),
				by: nameOf(person, this.id, this.people),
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
	look(): Look | Stopped {
		const stored = this.read();
		if (!stored) return { stopped: STOPPED_ANSWER };
		const { shared, missing } = stored;
		return { shared, recorded: this.recorded(), missing: [...this.missed(), ...missing] };
	}

	/** What was left out lately, before a change replaced it. */
	private missed(): string[] {
		return this.ctx.storage.sql
			.exec<{ missing: string }>(
				"SELECT missing FROM set_aside WHERE at > ? ORDER BY at",
				Date.now() - TELL_MS,
			)
			.toArray()
			.flatMap(({ missing }) => JSON.parse(missing) as string[]);
	}

	/** Every purchase, oldest first. */
	private purchases(): Purchase[] {
		return this.rows<Purchase>("purchases", purchaseSchema);
	}

	/** Every meal cooked, oldest first: the records, then the past days the plan still has. */
	private history(): CookedMeal[] {
		const plan = this.read()?.shared.plan ?? EMPTY_PLAN;
		return [...this.recorded(), ...cookedBefore(plan, utcDate(Date.now()), this.data)];
	}

	/** The meals that are no longer in the plan, oldest first. */
	private recorded(): CookedMeal[] {
		return this.rows<CookedMeal>("meals", cookedSchema);
	}

	/** The records that can be read, oldest first. The others stay where they are. */
	private rows<T>(table: "purchases" | "meals", schema: Parameters<typeof readRows>[1]): T[] {
		const rows = this.ctx.storage.sql
			.exec<{ json: string }>(`SELECT json FROM ${table} ORDER BY date, rowid`)
			.toArray();
		const { read, unreadable } = readRows<T>(rows, schema);
		if (unreadable > 0) this.report(`Rows of ${table} that can't be read: ${unreadable}`);
		return read;
	}

	/** What a phone is told, or `null` when it can't be told anything (`read`). */
	private message(done?: string): Extract<ServerMessage, { type: "state" }> | null {
		const stored = this.read();
		if (!stored) return null;
		const { rev, shared } = stored;
		const reset = this.lastReset();
		this.cookedOn ??= Object.fromEntries(lastCooked(this.recorded()));
		const cooked = this.cookedOn;
		return {
			type: "state",
			rev,
			...shared,
			...(Object.keys(cooked).length > 0 ? { cooked } : {}),
			...(reset === undefined ? {} : { reset }),
			...(done === undefined ? {} : { done }),
		};
	}
}

const attached = (phone?: WebSocket) =>
	phone?.deserializeAttachment() as Attached | null | undefined;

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
