import { describe, expect, it } from "vitest";
import { askSession } from "./session";

const FINE = { signedOut: false, refused: null };
const answering = (answer: { type?: string; status: number; json?: () => Promise<unknown> }) =>
	(async () => answer) as unknown as typeof fetch;

describe("askSession", () => {
	it("is signed in when the server answers, also when it is too old to know the question", async () => {
		expect(await askSession(answering({ type: "basic", status: 200 }))).toEqual(FINE);
		expect(await askSession(answering({ type: "basic", status: 404 }))).toEqual(FINE);
	});

	it("is signed out on a 401 or a redirect to the login page", async () => {
		expect(await askSession(answering({ type: "basic", status: 401 }))).toEqual({
			signedOut: true,
			refused: null,
		});
		expect(await askSession(answering({ type: "opaqueredirect", status: 0 }))).toEqual({
			signedOut: true,
			refused: null,
		});
	});

	it("passes on why the server refuses someone who is signed in", async () => {
		const said = (body: unknown) =>
			answering({ type: "basic", status: 403, json: async () => body });
		expect(await askSession(said({ refused: "Not on the list" }))).toEqual({
			signedOut: false,
			refused: "Not on the list",
		});
		expect(await askSession(said({}))).toEqual(FINE);
	});

	it("can't tell offline", async () => {
		const offline = (async () => {
			throw new TypeError("Failed to fetch");
		}) as unknown as typeof fetch;
		expect(await askSession(offline)).toBeNull();
	});
});
