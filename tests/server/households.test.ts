/**
 * Two households on one real server, with several people signed in at once: each has a login signed as
 * Cloudflare Access signs it, by keys this test serves in its place. One story, in order.
 */
import { createServer, type Server } from "node:http";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { addDays } from "../../src/lib/dates";
import type { Edit } from "../../src/lib/edits";
import { add, callTool, closePhones, connect, extras, localServer, today } from "./server";

const { http, start, stop, remove } = localServer(8800);
const LOGIN = "http://localhost:8801";
const RSA = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };

const person = (id: string, name: string, household: string) => ({
	id,
	name,
	emails: [`${id}@example.com`],
	household,
});
const [ada, zoe, eve] = [
	person("ada", "Ada", "home"),
	person("zoe", "Zoe", "home"),
	person("eve", "Evelyn", "mill"),
];
const mill = { id: "mill", name: "Mill Street", time_zone: "Europe/London" };
const list = (people: object[], households?: object[]) => JSON.stringify({ households, people });

let access: Server;
let keys: CryptoKeyPair;
const restart = async (PEOPLE: string) => {
	await stop();
	await start({ NO_LOGIN: "", ACCESS_TEAM: LOGIN, ACCESS_AUD: "app", PEOPLE });
};
beforeAll(async () => {
	keys = await crypto.subtle.generateKey(
		{ ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
		true,
		["sign", "verify"],
	);
	const jwk = { ...(await crypto.subtle.exportKey("jwk", keys.publicKey)), kid: "k1" };
	access = createServer((_, answer) => answer.end(JSON.stringify({ keys: [jwk] })));
	await new Promise<void>((done) => access.listen(8801, done));
	await restart(list([ada, zoe])); // as the list was before there were several
});
afterAll(async () => {
	access.close();
	await remove();
});
afterEach(closePhones);

async function login(who: string): Promise<Record<string, string>> {
	const exp = Date.now() / 1000 + 3600;
	const signed = [
		{ alg: "RS256", kid: "k1" },
		{ email: `${who}@example.com`, iss: LOGIN, aud: ["app"], exp },
	]
		.map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
		.join(".");
	const signature = await crypto.subtle.sign(RSA, keys.privateKey, Buffer.from(signed));
	return { "Cf-Access-Jwt-Assertion": `${signed}.${Buffer.from(signature).toString("base64url")}` };
}
/** The app, showing a household; without one, an app from before there were several. */
const phone = async (who: string, showing?: string) =>
	connect(http, showing === undefined ? "" : `?household=${showing}`, await login(who));
const read = async (who: string, path: string) => {
	const response = await fetch(`${http}/api/${path}`, { headers: await login(who) });
	return { status: response.status, text: await response.text() };
};
const post = async (who: string, path: string, body: object) =>
	(
		await fetch(`${http}/api/${path}`, {
			method: "POST",
			headers: { ...(await login(who)), Origin: http },
			body: JSON.stringify(body),
		})
	).status;
const use = async (who: string, tool: string, args: object = {}) =>
	callTool(http, tool, args, await login(who));

const heart = (person: string): Edit => ({ do: "heart", recipe: "carbonara", person, on: true });
const buy = (id: string): Edit => ({
	do: "buy",
	purchase: { id, date: today, key: "milk", name: id, unit: "ml", quantities: { total: 1000 } },
});
const meal = (id: string, days: number, recipe: string): Edit => ({
	do: "addMeal",
	id,
	date: addDays(today, days),
	recipe,
});
const recipe = (title: string) => ({
	recipe: {
		title,
		author: "Someone",
		servings: 2,
		ingredients: [{ ingredient: "salt" }],
		steps: ["Cook."],
	},
});
/** Everything a person can read, in the app and through an AI app. */
async function everything(who: string, household: string): Promise<string> {
	const { next } = await phone(who, household);
	const all = await Promise.all([
		next().then((state) => JSON.stringify(state)),
		...["household", "purchases", "history", "recipe-changes?id=carbonara", "me"].map(
			async (path) => (await read(who, path)).text,
		),
		...["get_week", "get_groceries", "get_history", "search_recipes", "get_cooking"].map((tool) =>
			use(who, tool),
		),
		use(who, "recipe_history", { recipe: "carbonara" }),
	]);
	return all.join("\n");
}
let homeBefore: string;

it("keeps what the first household has when another one is added", async () => {
	const a = await phone("ada");
	expect((await a.next()).rev).toBe(0);
	a.send("home-1", add("home-candles"), heart("ada"), buy("home-milk"), meal("h1", -2, "lasagna"));
	await a.next();
	expect(await use("ada", "add_recipe", recipe("Home Stew"))).toContain("Saved");
	expect(await use("ada", "hide_recipe", { recipe: "carbonara" })).toContain("Hidden");
	const before = await read("ada", "household");
	expect(await use("eve", "get_week")).toContain("not on the list of people");

	await restart(list([ada, zoe, eve], [mill]));
	expect(await read("ada", "household")).toEqual(before);
	homeBefore = await everything("ada", "home");
	for (const own of ["home-candles", "home-milk", "Home Stew", "Ada", "Zoe"])
		expect(homeBefore).toContain(own);
});

it("gives the new household its own of everything, and neither sees anything of the other", async () => {
	const a = await phone("ada", "home");
	const e = await phone("eve", "mill");
	await a.next();
	expect(await e.next()).toEqual({
		type: "state",
		rev: 0,
		plan: { dates: {}, extras: [] },
		ticks: {},
		purchases: [],
		household: { id: "mill", name: "Mill Street" },
		you: "eve",
		people: { eve: "Evelyn" },
	});
	const dish = { id: "mill-dish", date: today, recipe: "dal", servings: 2, step: 0, timers: [] };
	e.send("mill-1", add("mill-soap"), heart("eve"), buy("mill-milk"), meal("m1", -2, "hummus"), {
		do: "cook",
		cooking: dish,
	});
	expect(extras(await e.next())).toEqual(["mill-soap"]);
	expect(await use("eve", "add_recipe", recipe("Mill Pie"))).toContain("Saved");
	expect((await e.next()).recipes?.recipes).toHaveLength(1);
	expect(await use("eve", "hide_recipe", { recipe: "carbonara" })).toContain("Hidden");

	// Everyone's phones were open: the next thing this one hears is its own change.
	a.send("home-2", add("home-matches"));
	const heard = await a.next();
	expect(heard.done).toBe("home-2");
	expect(extras(heard)).toEqual(["home-candles", "home-matches"]);
	a.send("home-3", { do: "remove", ids: ["home-matches"] });
	await a.next();

	const [ours, theirs] = [await everything("ada", "home"), await everything("eve", "mill")];
	expect(ours).not.toMatch(/mill|eve/i);
	expect(theirs).not.toMatch(/home|\bada\b|zoe/i);
	for (const own of ["mill-soap", "mill-milk", "mill-dish", "Mill Pie", "Evelyn", "Hummus"])
		expect(theirs).toContain(own);
	const numbers = (text: string) => text.replaceAll(/"rev":\d+/g, "");
	expect(numbers(ours)).toBe(numbers(homeBefore));
	homeBefore = ours;
});

it("lets nothing through from an app that shows another household", async () => {
	const before = [await read("ada", "household"), await read("eve", "household")];
	// An older app doesn't say: what waits there was meant for the first household.
	for (const showing of [undefined, "home", "other"]) {
		await expect(phone("eve", showing)).rejects.toThrow("refused");
		const query = showing === undefined ? "" : `?household=${showing}`;
		expect(await post("eve", `erase${query}`, { erase: "everything" })).toBe(412);
		expect(await post("eve", `recipe${query}`, { do: "hide", recipe: "hummus" })).toBe(412);
	}
	await expect(phone("ada", "mill")).rejects.toThrow("refused");
	expect([await read("ada", "household"), await read("eve", "household")]).toEqual(before);

	// The first household's older apps go on as before, with what waited.
	const old = await phone("zoe");
	await old.next();
	old.send("late", add("home-late"));
	expect(extras(await old.next())).toEqual(["home-candles", "home-late"]);
	old.send("late-2", { do: "remove", ids: ["home-late"] });
	await old.next();
});

it("starts over in one household only", async () => {
	expect(await post("eve", "erase?household=mill", { erase: "everything" })).toBe(200);
	expect(await post("eve", "erase?household=mill", { erase: "history" })).toBe(200);
	const theirs = await everything("eve", "mill");
	expect(theirs).not.toMatch(/mill-|Mill Pie/);
	const numbers = (text: string) => text.replaceAll(/"rev":\d+/g, "");
	expect(numbers(await everything("ada", "home"))).toBe(numbers(homeBefore));
	const e = await phone("eve", "mill");
	await e.next();
	e.send("mill-2", add("mill-tea"), heart("eve"));
	expect(extras(await e.next())).toEqual(["mill-tea"]);
	expect(await use("eve", "hide_recipe", { recipe: "hummus" })).toContain("Hidden");
});

it("moves someone: they see only the new household, and leave no name in the old one", async () => {
	const sam = person("sam", "Sam", "mill");
	await restart(list([ada, zoe, { ...eve, household: "home" }, sam], [mill]));
	await expect(phone("eve", "mill")).rejects.toThrow("refused");
	expect(JSON.parse((await read("eve", "me")).text).household).toEqual({
		id: "home",
		name: "Home",
	});
	const e = await phone("eve", "home");
	const state = await e.next();
	expect(extras(state)).toEqual(["home-candles"]);
	expect(state.people).toEqual({ ada: "Ada", zoe: "Zoe", eve: "Evelyn" });
	expect(state.hearts).toEqual({ carbonara: ["ada"] }); // theirs stayed where it was
	expect(await everything("eve", "home")).not.toMatch(/mill|sam/i);

	const left = await everything("sam", "mill");
	expect(left).toContain("mill-tea");
	expect(left).not.toMatch(/Evelyn|\bada\b|zoe/i);
	expect(await use("sam", "recipe_history", { recipe: "hummus" })).toContain("eve");
});

it("gives nothing to someone who was removed, or whose household is a typo", async () => {
	for (const people of [
		[ada, zoe],
		[ada, zoe, { ...eve, household: "mil" }],
	]) {
		await restart(list(people, [mill]));
		for (const path of ["household", "purchases", "history", "me"])
			expect((await read("eve", path)).status).toBe(403);
		for (const showing of [undefined, "home", "mill"])
			await expect(phone("eve", showing)).rejects.toThrow("refused");
		expect(await post("eve", "erase?household=mill", { erase: "everything" })).toBe(403);
		expect(await use("eve", "get_week")).toContain("Ask whoever runs menu.lock");
	}
	expect(extras(await (await phone("ada", "home")).next())).toEqual(["home-candles"]);
}, 60_000);
