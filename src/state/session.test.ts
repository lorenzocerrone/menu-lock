import { describe, expect, it } from "vitest";
import { askSession } from "./session";

const FINE = { signedOut: false, refused: null, stopped: null, name: null, household: null };
const answering = (answer: { type?: string; status: number; json?: () => Promise<unknown> }) =>
	(async () => ({
		json: () => Promise.reject(new SyntaxError()),
		...answer,
		ok: answer.status === 200,
	})) as unknown as typeof fetch;

describe("askSession", () => {
	it("is signed in when the server answers, also when it is too old to know the question", async () => {
		expect(await askSession(answering({ type: "basic", status: 200 }))).toEqual(FINE);
		expect(await askSession(answering({ type: "basic", status: 404 }))).toEqual(FINE);
	});

	it("is signed out on a 401 or a redirect to the login page", async () => {
		expect(await askSession(answering({ type: "basic", status: 401 }))).toEqual({
			...FINE,
			signedOut: true,
		});
		expect(await askSession(answering({ type: "opaqueredirect", status: 0 }))).toEqual({
			...FINE,
			signedOut: true,
		});
	});

	it("passes on why the server refuses someone who is signed in", async () => {
		const said = (body: unknown) =>
			answering({ type: "basic", status: 403, json: async () => body });
		expect(await askSession(said({ refused: "Not on the list" }))).toEqual({
			...FINE,
			refused: "Not on the list",
		});
		expect(await askSession(said({}))).toEqual(FINE);
	});

	it("passes on that the server can't read the plan", async () => {
		const said = (body: unknown) =>
			answering({ type: "basic", status: 200, json: async () => body });
		const stopped = "Not right now";
		expect(await askSession(said({ id: "ada", stopped }))).toEqual({ ...FINE, stopped });
		expect(await askSession(said({ id: "ada", name: "Ada" }))).toEqual({ ...FINE, name: "Ada" });
		const household = { id: "mill", name: "Mill Street" };
		expect(await askSession(said({ name: "Eve", household }))).toEqual({
			...FINE,
			name: "Eve",
			household: "mill",
		});
	});

	it("can't tell offline", async () => {
		const offline = (async () => {
			throw new TypeError("Failed to fetch");
		}) as unknown as typeof fetch;
		expect(await askSession(offline)).toBeNull();
	});
});
