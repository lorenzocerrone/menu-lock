import { beforeAll, describe, expect, it } from "vitest";
import { NO_OWN } from "../src/lib/own";
import { type Env, HOUSEHOLD, handle, PERSON } from "./handle";

const TEAM = "https://team.cloudflareaccess.com";
const NOW = Date.UTC(2026, 11, 27, 12);
const RSA = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
const URL_ = "https://menu-lock.example.workers.dev/api/household";

const encode = (data: string | ArrayBuffer) => Buffer.from(data as string).toString("base64url");
const makeKey = () =>
	crypto.subtle.generateKey(
		{ ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
		true,
		["sign", "verify"],
	);

let ours: CryptoKeyPair;
let theirs: CryptoKeyPair;
let keys: (JsonWebKey & { kid: string })[];
beforeAll(async () => {
	[ours, theirs] = await Promise.all([makeKey(), makeKey()]);
	keys = [{ ...(await crypto.subtle.exportKey("jwk", ours.publicKey)), kid: "k1" }];
});

const CLAIMS = {
	email: "ada@example.com",
	iss: TEAM,
	aud: ["app"],
	exp: NOW / 1000 + 60,
	nbf: NOW / 1000 - 60,
};
async function token(claims: object = {}, head: object = {}, by = ours): Promise<string> {
	const signed = [
		{ alg: "RS256", kid: "k1", ...head },
		{ ...CLAIMS, ...claims },
	]
		.map((part) => encode(JSON.stringify(part)))
		.join(".");
	const signature = await crypto.subtle.sign(RSA, by.privateKey, new TextEncoder().encode(signed));
	return `${signed}.${encode(signature)}`;
}

const person = (id: string, household = "home") => ({
	id,
	name: `${id} the cook`,
	emails: [`${id}@example.com`],
	household,
});
const HOME_ = { id: "home", name: "Home" };
const list = (...people: object[]) => JSON.stringify({ people });

let reached = 0;
let stopped: () => Promise<string | null> = async () => null;
let changeRecipes: ReturnType<Env["HOUSEHOLD"]["getByName"]>["changeRecipes"];
let erase: ReturnType<Env["HOUSEHOLD"]["getByName"]>["erase"];
/** Which household was asked, and for whom. */
let asked: (string | null)[] = [];
/** Which household it was told it is. */
let told: string | null = null;
const env: Env = {
	HOUSEHOLD: {
		getByName: (household) => ({
			fetch: async (request) => {
				reached++;
				asked = [household, request.headers.get(PERSON)];
				told = request.headers.get(HOUSEHOLD);
				return new Response("the plan");
			},
			stopped: () => stopped(),
			recipes: async () => NO_OWN,
			look: () => Promise.reject(new Error("not in these tests")),
			change: () => Promise.reject(new Error("not in these tests")),
			cook: () => Promise.reject(new Error("not in these tests")),
			versions: () => Promise.reject(new Error("not in these tests")),
			changeRecipe: () => Promise.reject(new Error("not in these tests")),
			changeRecipes: (...call) => changeRecipes(...call),
			erase: (...call) => erase(...call),
		}),
	},
	ACCESS_TEAM: TEAM,
	ACCESS_AUD: "app",
	PEOPLE: list(person("ada"), person("zoe")),
};
/** The status, and whether the household was reached. */
async function ask(
	jwt: string | null,
	headers: Record<string, string> = {},
	more: Partial<Env> = {},
	url = URL_,
	method = "GET",
) {
	reached = 0;
	const request = new Request(url, { method });
	// Read back by `handle`, but forbidden to set on a browser-like Request.
	const all = new Headers({ ...headers, ...(jwt ? { "Cf-Access-Jwt-Assertion": jwt } : {}) });
	Object.defineProperty(request, "headers", { value: all });
	const { status } = await handle(request, { ...env, ...more }, async () => keys, NOW);
	return [status, reached];
}

describe("the server", () => {
	it("lets a signed-in request through", async () => {
		expect(await ask(await token())).toEqual([200, 1]);
		expect(await ask(await token({ aud: "app" }))).toEqual([200, 1]);
	});

	it("refuses everyone else", async () => {
		const good = await token();
		const [head, , signature] = good.split(".");
		const forged = encode(JSON.stringify({ ...CLAIMS, exp: CLAIMS.exp + 9999 }));
		const bad = [
			null,
			"",
			"nonsense",
			"a.b.c",
			`${good}.more`,
			`${head}.${forged}.${signature}`,
			await token({ aud: ["another app"] }),
			await token({ email: undefined }),
			await token({ iss: "https://evil.cloudflareaccess.com" }),
			await token({ exp: NOW / 1000 - 1 }),
			await token({ exp: undefined }),
			await token({ nbf: NOW / 1000 + 3600 }),
			await token({}, { alg: "none" }),
			await token({}, { kid: "k2" }),
			await token({}, {}, theirs),
		];
		for (const jwt of bad) expect(await ask(jwt)).toEqual([403, 0]);
	});

	it("stays closed when it isn't told which login to trust", async () => {
		expect(await ask(await token(), {}, { ACCESS_AUD: "" })).toEqual([403, 0]);
		expect(await ask(await token({ aud: undefined }), {}, { ACCESS_AUD: "" })).toEqual([403, 0]);
	});

	it("tells what was changed in a recipe only to who is signed in", async () => {
		const url = `${new URL(URL_).origin}/api/recipe-changes?id=dal`;
		expect(await ask(await token(), {}, {}, url)).toEqual([200, 1]);
		expect(await ask(null, {}, {}, url)).toEqual([403, 0]);
	});
	it("lets only the app itself open a live connection", async () => {
		const jwt = await token();
		const open = (origin: Record<string, string>) => ask(jwt, { Upgrade: "websocket", ...origin });
		expect(await open({ Origin: new URL(URL_).origin })).toEqual([200, 1]);
		expect(await open({ Origin: "https://evil.example" })).toEqual([403, 0]);
		expect(await open({})).toEqual([403, 0]);
	});

	it("has three addresses to read from, and one for AI apps", async () => {
		const jwt = await token();
		const bought = URL_.replace("household", "purchases");
		const cooked = URL_.replace("household", "history");
		for (const url of [bought, cooked]) {
			expect(await ask(jwt, {}, {}, url)).toEqual([200, 1]);
			expect(await ask(null, {}, {}, url)).toEqual([403, 0]);
		}
		expect(await ask(jwt, {}, {}, URL_, "POST")).toEqual([405, 0]);
		const mcp = URL_.replace("household", "mcp");
		expect(await ask(null, {}, {}, mcp, "POST")).toEqual([403, 0]);
		expect(await ask(jwt, {}, {}, mcp, "POST")).toEqual([415, 0]); // let in; it sent nothing
		expect(await ask(jwt, {}, {}, `${URL_}/other`)).toEqual([404, 0]);
	});

	const answer = async (
		jwt: string | null,
		path: string,
		more: Partial<Env> = {},
		body?: object,
		origin = "",
	) => {
		reached = 0;
		const url = URL_.replace("household", path);
		const init = body ? { method: "POST", body: JSON.stringify(body) } : {};
		const request = new Request(url, init);
		const headers = {
			"Content-Type": "application/json",
			[PERSON]: "somebody",
			...(origin ? { Origin: origin } : {}),
		};
		Object.defineProperty(request, "headers", {
			value: new Headers({ ...headers, ...(jwt ? { "Cf-Access-Jwt-Assertion": jwt } : {}) }),
		});
		return handle(request, { ...env, ...more }, async () => keys, NOW);
	};

	it("knows the person by the login, whatever the phone says", async () => {
		await answer(await token(), "household");
		expect(asked).toEqual(["home", "ada"]);
		await answer(await token({ email: "Zoe@Example.com" }), "household");
		expect(asked).toEqual(["home", "zoe"]);
		const me = await answer(await token(), "me");
		expect([me.status, await me.json()]).toEqual([
			200,
			{ id: "ada", name: "ada the cook", household: HOME_ },
		]);
	});

	describe("with several households", () => {
		const MILL = { id: "mill", name: "Mill Street", time_zone: "Pacific/Auckland" };
		const PEOPLE = JSON.stringify({
			households: [MILL],
			people: [person("ada"), person("eve", "mill")],
		});
		const app = new URL(URL_).origin;
		const live = { Upgrade: "websocket", Origin: app };
		const as = (who: string) => token({ email: `${who}@example.com` });

		it("asks only the one the person is in, and tells it which it is", async () => {
			for (const [who, household] of [
				["ada", "home"],
				["eve", "mill"],
			] as const) {
				await ask(
					await as(who),
					{ ...live, [HOUSEHOLD]: "other" },
					{ PEOPLE },
					`${URL_}?household=${household}`,
				);
				expect(asked).toEqual([household, who]);
				expect(told).toBe(household);
			}
			const me = await (await answer(await as("eve"), "me?household=home", { PEOPLE })).json();
			expect(me).toEqual({
				id: "eve",
				name: "eve the cook",
				household: { id: "mill", name: "Mill Street" },
			});
		});

		it("does nothing for an app that shows another one, and takes one that doesn't say for the first", async () => {
			const calls: unknown[] = [];
			changeRecipes = async (...call) => {
				calls.push(call);
				return { text: "Done" };
			};
			erase = async (...call) => {
				calls.push(call);
				return true;
			};
			const hide = { do: "hide", recipe: "dal" };
			for (const [who, showing, ok] of [
				["ada", "", true],
				["ada", "?household=home", true],
				["ada", "?household=mill", false],
				["ada", "?household=", false],
				["eve", "", false], // an older app: what it has is of the first household
				["eve", "?household=home", false],
				["eve", "?household=mill", true],
			] as const) {
				const jwt = await as(who);
				const status = ok ? 200 : 412;
				expect(await ask(jwt, live, { PEOPLE }, URL_ + showing)).toEqual([status, ok ? 1 : 0]);
				calls.length = 0;
				for (const [path, body] of [
					["recipe", hide],
					["erase", { erase: "everything" }],
				] as const)
					expect((await answer(jwt, path + showing, { PEOPLE }, body, app)).status).toBe(status);
				expect(calls).toHaveLength(ok ? 2 : 0);
				// Reading by hand needs no more than the login.
				const read = await ask(jwt, {}, { PEOPLE }, URL_ + showing);
				expect(read[0]).toBe(ok || showing === "" ? 200 : 412);
			}
		});

		it("goes by the day it is where the household is", async () => {
			const days: string[] = [];
			erase = async (_, __, today) => {
				days.push(today);
				return true;
			};
			for (const [who, at] of [
				["ada", "home"],
				["eve", "mill"],
			] as const)
				await answer(await as(who), `erase?household=${at}`, { PEOPLE }, { erase: "history" }, app);
			expect(days).toEqual(["2026-12-27", "2026-12-28"]);
		});
	});

	it("changes a recipe for the app itself, in the name of who is signed in", async () => {
		const calls: unknown[] = [];
		changeRecipes = async (...call) => {
			calls.push(call);
			return { text: "Done" };
		};
		const hide = { do: "hide", recipe: "dal" };
		const app = new URL(URL_).origin;
		const post = async (jwt: string | null, body: object, origin: string) =>
			(await answer(jwt, "recipe", {}, body, origin)).status;
		const ada = await token();
		expect(await post(ada, hide, app)).toBe(200);
		expect(calls).toEqual([[[hide], "ada", "2026-12-27"]]);
		const both = [hide, { do: "hide", recipe: "hummus" }];
		expect(await post(ada, both, app)).toBe(200);
		expect(calls.pop()).toEqual([both, "ada", "2026-12-27"]);
		const recipe = { id: "dal", title: "Dal", author: "Ada", servings: 2 };
		const all = { ...recipe, ingredients: [{ ingredient: "salt" }], steps: ["Cook."] };
		const change = { do: "change", version: 0, recipe: all };
		expect(await post(ada, change, app)).toBe(200);
		expect(calls.pop()).toEqual([[change], "ada", "2026-12-27"]);
		const { id: _, ...fresh } = all;
		const nduja = { key: "nduja", name: "Nduja", unit: "g", aisle: "Meat" };
		const add = { do: "add", recipe: fresh, ingredients: [nduja] };
		expect(await post(ada, add, app)).toBe(200);
		expect(calls.pop()).toEqual([[add], "ada", "2026-12-27"]);
		expect(await post(ada, hide, "https://evil.example")).toBe(403);
		expect(await post(ada, hide, "")).toBe(403);
		expect(await post(null, hide, app)).toBe(403);
		expect(await post(await token({ email: "eve@example.com" }), hide, app)).toBe(403);
		for (const body of [
			{},
			[],
			[hide, hide],
			{ ...hide, person: "zoe" },
			{ do: "restore", recipe: "dal" },
			{ ...change, version: undefined },
			{ ...change, recipe },
			{ ...change, ingredients: [{ key: "Nduja", name: "Nduja" }] },
			{ ...change, do: "add" },
			[change],
		])
			expect(await post(ada, body, app)).toBe(400);
		expect((await answer(ada, "recipe")).status).toBe(405);
		expect(calls).toHaveLength(1);

		changeRecipes = async () => ({ text: "No", failed: true });
		expect(await post(ada, hide, app)).toBe(409);
		changeRecipes = () => Promise.reject(new Error("older code"));
		expect(await post(ada, hide, app)).toBe(503);
	});

	it("starts over for the app itself, in the name of who is signed in", async () => {
		const calls: unknown[] = [];
		erase = async (...call) => {
			calls.push(call);
			return true;
		};
		const app = new URL(URL_).origin;
		const post = async (jwt: string | null, body: object, origin = app) =>
			(await answer(jwt, "erase", {}, body, origin)).status;
		const ada = await token();
		for (const what of ["everything", "history"]) {
			expect(await post(ada, { erase: what })).toBe(200);
			expect(calls.pop()).toEqual([what, "ada", "2026-12-27"]);
		}
		const all = { erase: "everything" };
		expect(await post(ada, all, "https://evil.example")).toBe(403);
		expect(await post(ada, all, "")).toBe(403);
		expect(await post(null, all)).toBe(403);
		expect(await post(await token({ email: "eve@example.com" }), all)).toBe(403);
		for (const body of [{}, { erase: "recipes" }, { ...all, person: "zoe" }])
			expect(await post(ada, body)).toBe(400);
		expect((await answer(ada, "erase")).status).toBe(405);
		expect(calls).toEqual([]);

		erase = async () => false;
		expect(await post(ada, all)).toBe(409);
		erase = () => Promise.reject(new Error("older code"));
		expect(await post(ada, all)).toBe(503);
	});

	it("tells the app when the shared plan can't be read, and does without a household that can't say", async () => {
		const me = async () => (await answer(await token(), "me")).json();
		stopped = async () => "Not right now";
		expect(await me()).toEqual({
			id: "ada",
			name: "ada the cook",
			household: HOME_,
			stopped: "Not right now",
		});
		stopped = () => Promise.reject(new Error("no such method"));
		expect(await me()).toEqual({ id: "ada", name: "ada the cook", household: HOME_ });
		stopped = async () => null;
	});

	it("gives nothing to someone who isn't on the list, and says why", async () => {
		const eve = await token({ email: "eve@example.com" });
		const ada = await token();
		for (const [jwt, more] of [
			[eve, {}],
			[ada, { PEOPLE: "" }],
			[ada, { PEOPLE: list(person("ada", "hmoe")) }],
			[ada, { PEOPLE: list(person("ada"), { ...person("eva"), emails: ["ada@example.com"] }) }],
		] as const) {
			for (const path of ["household", "purchases", "history", "me"]) {
				const response = await answer(jwt, path, more);
				expect(response.status).toBe(403);
				expect(await response.json()).toEqual({ refused: expect.stringContaining("signed in as") });
				expect(reached).toBe(0);
			}
			// An AI app connects, and every tool says why (the household would throw here).
			const call = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_week" } };
			const { result } = await (await answer(jwt, "mcp", more, call)).json();
			expect(result).toMatchObject({ isError: true });
			expect(result.content[0].text).toContain("signed in as");
		}
	});
});
