import { expect, it } from "vitest";
import { askChanges, sendWish } from "./recipeChanges";

const changes = [{ version: 1, date: "2026-12-28", by: "Ada", what: "New recipe" }];
const from = (response: () => Response) => askChanges("a&b", async () => response());

it("gets the changes of a recipe, or says that it can't", async () => {
	let asked: unknown;
	const got = await askChanges("a&b", async (url) => {
		asked = url;
		return Response.json({ changes });
	});
	expect(got).toEqual(changes);
	expect(asked).toBe("/api/recipe-changes?id=a%26b");

	expect(await from(() => new Response("Sign in first", { status: 403 }))).toBeNull();
	expect(await from(() => new Response("<!doctype html>"))).toBeNull(); // no server there
	const offline = () => Promise.reject(new TypeError("offline"));
	expect(await askChanges("a", offline)).toBeNull();
});

it("sends a change, and tells a refusal from a server that can't be reached", async () => {
	const wish = { do: "hide", recipe: "dal" } as const;
	let body: unknown;
	const saved = await sendWish(wish, async (_, init) => {
		body = JSON.parse(String(init?.body));
		return Response.json({ saved: true });
	});
	expect([saved, body]).toEqual(["saved", wish]);
	const how = (response: () => Response) => sendWish(wish, async () => response());
	expect(await how(() => Response.json({ saved: false }, { status: 409 }))).toBe("refused");
	expect(await how(() => new Response("Sign in first", { status: 403 }))).toBe("unreachable");
	expect(await how(() => new Response("<!doctype html>"))).toBe("unreachable");
	const offline = () => Promise.reject(new TypeError("offline"));
	expect(await sendWish(wish, offline)).toBe("unreachable");
});
