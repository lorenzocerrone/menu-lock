import { expect, it } from "vitest";
import { askHistorySize } from "./erase";
import { post } from "./post";

it("sends a change, and tells a refusal from a server that can't be reached", async () => {
	const wish = { do: "hide", recipe: "dal" } as const;
	let body: unknown;
	let asked: unknown;
	const saved = await post("recipe", wish, async (url, init) => {
		asked = url;
		body = JSON.parse(String(init?.body));
		return Response.json({ saved: true });
	});
	expect([saved, body]).toEqual(["saved", wish]);
	expect(asked).toBe("/api/recipe?household=home"); // what is on this screen
	const how = (response: () => Response) => post("recipe", wish, async () => response());
	expect(await how(() => Response.json({ saved: false }, { status: 409 }))).toBe("refused");
	expect(await how(() => new Response("Sign in first", { status: 403 }))).toBe("unreachable");
	expect(await how(() => new Response("<!doctype html>"))).toBe("unreachable");
	expect(await how(() => new Response("Another household", { status: 412 }))).toBe("unreachable");
	const offline = () => Promise.reject(new TypeError("offline"));
	expect(await post("recipe", wish, offline)).toBe("unreachable");
});

it("says how much history there is, or that there is no telling", async () => {
	const lists: Record<string, unknown> = { "/api/history": [1, 2], "/api/purchases": [1] };
	expect(
		await askHistorySize(async (url) =>
			Response.json(lists[String(url).replace("?household=home", "")]),
		),
	).toEqual({
		cooked: 2,
		bought: 1,
	});
	expect(await askHistorySize(async () => new Response("<!doctype html>"))).toBeNull();
	expect(await askHistorySize(async () => Response.json({}))).toBeNull();
	expect(await askHistorySize(() => Promise.reject(new TypeError("offline")))).toBeNull();
});
