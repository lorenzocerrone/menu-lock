import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fixtureData, recipeFile, testId } from "../lib/fixtures";
import type { ServerMessage } from "../lib/household";
import { EMPTY_PLAN } from "../lib/plan";
import { NOTHING_STORED } from "../lib/stored";
import { createAppStore } from "./store";
import { type Socket, startSync } from "./sync";

const TODAY = "2026-10-25";
const data = fixtureData([recipeFile("dal", 4, [{ ingredient: "onion", amount: 1 }])]);
const EMPTY: ServerMessage = { type: "state", rev: 1, plan: EMPTY_PLAN, ticks: {} };

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** A phone with its connections: `at(-1)` is the newest one. */
function phone() {
	const store = createAppStore(data, TODAY, NOTHING_STORED, testId);
	const sockets: (Socket & { sent: string[]; closed: boolean })[] = [];
	const offline: boolean[] = [];
	const sync = startSync(store, {
		open: () => {
			const socket = {
				sent: [] as string[],
				closed: false,
				send: (text: string) => void socket.sent.push(text),
				close: () => {
					socket.closed = true;
				},
				onmessage: null,
				onclose: null,
			};
			sockets.push(socket);
			return socket;
		},
		onOffline: (is) => offline.push(is),
	});
	const current = () => {
		const socket = sockets.at(-1);
		if (!socket) throw new Error("no connection");
		return socket;
	};
	const hear = (message: ServerMessage | "pong") =>
		current().onmessage?.({ data: message === "pong" ? message : JSON.stringify(message) });
	const add = (name: string) => store.getState().addExtra({ kind: "custom", name, quantity: null });
	const waiting = () => store.getState().waiting.map((batch) => batch.id);
	const sent = () =>
		current()
			.sent.filter((t) => t !== "ping")
			.map((t) => JSON.parse(t));
	return { store, sync, sockets, offline, current, hear, add, waiting, sent };
}

it("sends each change once, in order, after the server's state has arrived", () => {
	const p = phone();
	p.add("Soap");
	p.add("Candles");
	expect(p.sent()).toEqual([]);
	p.hear(EMPTY);
	p.add("Milk");
	expect(p.sent().map((batch) => batch.id)).toEqual(p.waiting());
	expect(p.sent()[0]).toMatchObject({ today: TODAY, edits: [{ do: "addExtra" }] });
	p.hear(EMPTY); // someone else's news doesn't make it send again
	expect(p.sent()).toHaveLength(3);
});

it("sends again, under the same id, what a lost connection left unanswered", () => {
	const p = phone();
	p.hear(EMPTY);
	p.add("Soap");
	const [first] = p.sent();
	p.current().onclose?.();
	vi.advanceTimersByTime(1_000);
	expect(p.sockets).toHaveLength(2);
	p.hear(EMPTY);
	expect(p.sent()).toEqual([first]);
	p.hear({ ...(EMPTY as object), done: first.id } as ServerMessage);
	expect(p.waiting()).toEqual([]);
});

it("notices a connection that died without saying so", () => {
	const p = phone();
	p.hear(EMPTY);
	p.sync.wake(); // the phone is unlocked
	expect(p.current().sent).toEqual(["ping"]);
	p.hear("pong");
	vi.advanceTimersByTime(20_000);
	expect(p.sockets).toHaveLength(1);
	p.sync.wake();
	vi.advanceTimersByTime(8_000); // silence
	expect(p.sockets[0]?.closed).toBe(true);
	vi.advanceTimersByTime(1_000);
	expect(p.sockets).toHaveLength(2);
	p.sockets[0]?.onclose?.(); // the old one's end, late, changes nothing
	vi.advanceTimersByTime(5_000);
	expect(p.sockets).toHaveLength(2);
});

it("tries less and less often, and at once when the phone is looked at", () => {
	const p = phone();
	const fail = () => p.current().onclose?.();
	fail();
	for (const wait of [1, 2, 4, 8, 16, 30, 30]) {
		const before = p.sockets.length;
		vi.advanceTimersByTime(wait * 1000 - 1);
		expect(p.sockets).toHaveLength(before);
		vi.advanceTimersByTime(1);
		expect(p.sockets).toHaveLength(before + 1);
		fail();
	}
	const before = p.sockets.length;
	p.sync.wake();
	expect(p.sockets).toHaveLength(before + 1);
});

it("says it is offline only when that lasts", () => {
	const p = phone();
	p.hear(EMPTY);
	p.current().onclose?.();
	vi.advanceTimersByTime(1_000);
	p.hear(EMPTY);
	vi.advanceTimersByTime(5_000);
	expect(p.offline).not.toContain(true);
	p.sync.lost();
	vi.advanceTimersByTime(3_000);
	expect(p.offline.at(-1)).toBe(true);
	p.sync.wake();
	p.hear(EMPTY);
	expect(p.offline.at(-1)).toBe(false);
});

it("drops what was changed before a reset it hears of only now, and says how much", () => {
	const p = phone();
	p.hear(EMPTY);
	p.add("Milk");
	expect(p.sent()[0]).toMatchObject({ reset: "" }); // it knows of none
	p.hear({ ...(EMPTY as object), done: p.sent()[0].id } as ServerMessage);
	p.sync.lost();
	p.add("Soap");
	p.add("Candles");
	p.sync.wake();
	const after = { ...(EMPTY as object), rev: 9, reset: "r1" } as ServerMessage;
	p.hear(after);
	expect(p.sent()).toEqual([]);
	expect(p.waiting()).toEqual([]);
	expect(p.store.getState()).toMatchObject({ plan: EMPTY_PLAN, dropped: 2, reset: "r1" });

	p.add("Glue"); // made after it, so it counts
	p.hear(after);
	expect(p.sent()).toMatchObject([{ reset: "r1" }]);
	p.hear(EMPTY); // an older server says nothing of resets
	expect(p.waiting()).toHaveLength(1);
	expect(p.store.getState()).toMatchObject({ dropped: 2, reset: "r1" });
	p.store.getState().seenDropped();
	expect(p.store.getState().dropped).toBe(0);
});
