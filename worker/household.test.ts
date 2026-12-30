import { beforeAll, expect, it, vi } from "vitest";
import type { Env } from "./handle";
import { Household } from "./household";

// The rest is tested with the real server (tests/server/). This can't be: there, connections
// don't outlive a change of the list, as they do on Cloudflare while the household sleeps.
beforeAll(() => {
	vi.stubGlobal("WebSocketRequestResponsePair", class {});
});

const phone = (attached: unknown) => ({
	send: vi.fn(),
	close: vi.fn(),
	deserializeAttachment: () => attached,
});

/** The household wakes up with these phones connected and this list. */
function wake(phones: ReturnType<typeof phone>[], PEOPLE?: string, state?: object, name = "home") {
	const exec = vi.fn((query: string) => ({
		toArray: () => (state && query.endsWith("FROM state") ? [state] : []),
	}));
	const ctx = {
		id: name ? { name } : {},
		storage: { sql: { exec }, transactionSync: (work: () => void) => work() },
		getWebSockets: () => phones,
		setWebSocketAutoResponse: () => {},
	};
	const household = new Household(
		ctx as unknown as DurableObjectState,
		{ ...(PEOPLE === undefined ? {} : { PEOPLE }) } as Env,
	);
	exec.mockClear();
	return { household, exec };
}

const person = (id: string, ...emails: string[]) => ({ id, name: id, emails, household: "home" });
const LIST = JSON.stringify({
	people: [
		person("ada", "ada@new.example"),
		person("eve", "eve@example.com"),
		person("other", "eve@example.com"),
	],
});

it("closes the phones of whoever left the list when it wakes, and takes nothing from them", async () => {
	const ada = phone({ person: "ada" }); // with a new email since
	const gone = phone({ person: "grace" });
	const nameless = phone(null); // connected before connections had a person
	const { household, exec } = wake([ada, gone, nameless], LIST);
	expect(ada.close).not.toHaveBeenCalled();
	for (const { close } of [gone, nameless]) expect(close).toHaveBeenCalledOnce();

	const batch = JSON.stringify({ id: "b", today: "2026-12-28", edits: [] });
	for (const socket of [gone, nameless]) {
		await household.webSocketMessage(socket as unknown as WebSocket, batch);
		expect(socket.send).not.toHaveBeenCalled();
	}
	expect(exec).not.toHaveBeenCalled();
	await household.webSocketMessage(ada as unknown as WebSocket, "not json");
	expect(ada.send).toHaveBeenCalledOnce();
});

it("closes the phones of whoever is in another household now", async () => {
	const PEOPLE = JSON.stringify({
		households: [{ id: "mill", name: "Mill Street", time_zone: "Europe/London" }],
		people: [
			person("ada", "ada@example.com"),
			{ ...person("eve", "eve@example.com"), household: "mill" },
		],
	});
	const batch = JSON.stringify({ id: "b", today: "2026-12-28", edits: [] });
	const ada = phone({ person: "ada", household: "home" });
	const moved = phone({ person: "eve", household: "home" });
	const { household } = wake([ada, moved], PEOPLE);
	expect(ada.close).not.toHaveBeenCalled();
	expect(moved.close).toHaveBeenCalledOnce();
	await household.webSocketMessage(moved as unknown as WebSocket, batch);
	expect(moved.send).not.toHaveBeenCalled();

	// Woken by a phone, and not told its own name: the phone knows.
	const mill = [
		phone({ person: "eve", household: "mill" }),
		phone({ person: "ada", household: "mill" }),
	];
	wake(mill, PEOPLE, undefined, "");
	expect(mill.map(({ close }) => close.mock.calls.length)).toEqual([0, 1]);
});

it.each([
	["is from a newer version", { shape: 3, rev: 9, json: '{"plan":{"dates":{},"extras":[]}}' }],
	["can't be read", { shape: 2, rev: 9, json: "{ broken" }],
])("closes every phone when what is stored %s, and refuses no change", async (_, state) => {
	const log = vi.spyOn(console, "error").mockImplementation(() => {});
	const ada = phone({ person: "ada" });
	const { household, exec } = wake([ada], LIST, state);
	expect(ada.close).toHaveBeenCalledOnce();
	// An answer, also "refused", would make the phone forget its change.
	for (const sent of ["not json", '{"id":"b","today":"2026-12-28","edits":[{"do":"new"}]}'])
		await household.webSocketMessage(ada as unknown as WebSocket, sent);
	expect(ada.close).toHaveBeenCalledTimes(3);
	expect(ada.send).not.toHaveBeenCalled();
	expect(exec.mock.calls.every(([query]) => query.startsWith("SELECT"))).toBe(true);
	expect(log).toHaveBeenCalledOnce();
	log.mockRestore();
});

it("closes every phone when the list is gone", () => {
	const ada = phone({ person: "ada" });
	wake([ada]);
	expect(ada.close).toHaveBeenCalledOnce();
});
