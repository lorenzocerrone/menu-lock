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
function wake(phones: ReturnType<typeof phone>[], PEOPLE?: string) {
	const exec = vi.fn(() => ({ toArray: () => [] }));
	const ctx = {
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

it("closes every phone when the list is gone", () => {
	const ada = phone({ person: "ada" });
	wake([ada]);
	expect(ada.close).toHaveBeenCalledOnce();
});
