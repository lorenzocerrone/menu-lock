import { expect, it } from "vitest";
import { askChanges } from "./recipeChanges";

const changes = [{ version: 1, date: "2026-12-28", by: "Ada", what: "New recipe" }];
const from = (response: () => Response) => askChanges("a&b", async () => response());

it("gets the changes of a recipe, or says that it can't", async () => {
	let asked: unknown;
	const got = await askChanges("a&b", async (url) => {
		asked = url;
		return Response.json({ changes });
	});
	expect(got).toEqual(changes);
	expect(asked).toBe("/api/recipe-changes?household=home&id=a%26b");

	expect(await from(() => new Response("Sign in first", { status: 403 }))).toBeNull();
	expect(await from(() => new Response("<!doctype html>"))).toBeNull(); // no server there
	const offline = () => Promise.reject(new TypeError("offline"));
	expect(await askChanges("a", offline)).toBeNull();
});
