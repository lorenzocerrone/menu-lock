import { describe, expect, it } from "vitest";
import { askSignedOut } from "./session";

const answering = (answer: { type?: string; status: number }) =>
	(async () => answer) as unknown as typeof fetch;

describe("askSignedOut", () => {
	it("is signed in when the server answers, whatever it says about the file", async () => {
		expect(await askSignedOut(answering({ type: "basic", status: 200 }))).toBe(false);
		expect(await askSignedOut(answering({ type: "basic", status: 404 }))).toBe(false);
	});

	it("is signed out on a 401 or a redirect to the login page", async () => {
		expect(await askSignedOut(answering({ type: "basic", status: 401 }))).toBe(true);
		expect(await askSignedOut(answering({ type: "opaqueredirect", status: 0 }))).toBe(true);
	});

	it("can't tell offline", async () => {
		const offline = (async () => {
			throw new TypeError("Failed to fetch");
		}) as unknown as typeof fetch;
		expect(await askSignedOut(offline)).toBeNull();
	});
});
