import { createServer, request as forward, type IncomingMessage, type Server } from "node:http";
import { connect } from "node:net";
import { type Browser, devices, expect, type Page, test } from "@playwright/test";
import { fakeAccess, MILL, peopleList, person } from "../server/login";
import { localServer } from "../server/server";
import { iso, row } from "./helpers";

// Two households on the real server, with a phone each. One story, in order.
test.describe.configure({ mode: "serial" });

const DOOR = "http://localhost:4177";
const server = localServer(4176);
const [ada, eve] = [person("ada", "Ada", "home"), person("eve", "Evelyn", "mill")];
let access: Awaited<ReturnType<typeof fakeAccess>>;
let door: Server;
let a: Page;
let e: Page;

/** Who a phone is signed in as is in its cookie; Access puts the login on each request, live connections too. */
async function signed({ headers }: IncomingMessage) {
	const who = /who=(\w+)/.exec(headers.cookie ?? "")?.[1] ?? "nobody";
	const { host } = new URL(server.http);
	const origin = headers.origin === DOOR ? { origin: server.http } : {};
	return { ...headers, host, ...origin, ...(await access.login(who)) };
}
const restart = async (people: object[]) => {
	await server.stop();
	await server.start({ ...access.vars, PEOPLE: peopleList(people, [MILL]) });
};
/** The app is looked at again. */
const wake = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("online")));

async function phone(browser: Browser, who: string, stored?: object): Promise<Page> {
	const context = await browser.newContext({ ...devices["Pixel 7"], baseURL: DOOR });
	await context.addCookies([{ name: "who", value: who, url: DOOR }]);
	const page = await context.newPage();
	if (stored) {
		await page.goto("/icons/icon.svg"); // the same address, without the app
		await page.evaluate(
			(state) => localStorage.setItem("menu-lock.state", state),
			JSON.stringify(stored),
		);
	}
	return page;
}
const addExtra = async (page: Page, text: string) => {
	await page.getByLabel("Add an extra").fill(text);
	await page.getByLabel("Add an extra").press("Enter");
};
const kept = async (page: Page, key: string): Promise<string> => {
	const read = () => page.evaluate((name) => localStorage.getItem(name) ?? "", key);
	return read().catch(async (error: Error) => {
		// The app loads itself again when it changes household: ask the new page.
		if (!/context was destroyed|navigation/.test(error.message)) throw error;
		await page.waitForLoadState();
		return read();
	});
};

/** What a phone from before there were several households has: a plan, and a change that wasn't sent. */
const older = (extra: string) => ({
	version: 1,
	plan: { dates: { [iso(1)]: ["lasagna"] }, extras: [] },
	waiting: [
		{
			id: `waiting-${extra}`,
			edits: [{ do: "addExtra", id: extra, item: { kind: "custom", name: extra, quantity: null } }],
		},
	],
});

test.beforeAll(async ({ browser }) => {
	test.setTimeout(90_000);
	access = await fakeAccess(4178);
	await restart([ada, eve]);
	door = createServer(async (asked, answer) => {
		const { method = "GET", url = "/" } = asked;
		const headers = await signed(asked);
		asked.pipe(
			forward(server.http + url, { method, headers }, (got) => {
				answer.writeHead(got.statusCode ?? 502, got.headers);
				got.pipe(answer);
			}).on("error", () => answer.destroy()),
		);
	});
	door.on("upgrade", async (asked: IncomingMessage, socket) => {
		const lines = Object.entries(await signed(asked)).map(([name, value]) => `${name}: ${value}`);
		const to = connect(Number(new URL(server.http).port), "localhost", () => {
			to.write(`GET ${asked.url} HTTP/1.1\r\n${lines.join("\r\n")}\r\n\r\n`);
			to.pipe(socket).pipe(to);
		});
		for (const end of [to, socket])
			end.on("error", () => {
				to.destroy();
				socket.destroy();
			});
	});
	await new Promise<void>((done) => door.listen(4177, done));
	a = await phone(browser, "ada", older("Candles"));
	e = await phone(browser, "eve", older("Balloons"));
});
test.afterAll(async () => {
	for (const page of [a, e]) await page?.context().close();
	door?.close();
	access?.close();
	await server.remove();
});

test("an older phone of the first household keeps its plan, and what waited is sent", async () => {
	await a.goto("/#/grocery");
	await expect(row(a, "Candles")).toBeVisible();
	await expect.poll(() => kept(a, "menu-lock.state")).toContain('"waiting":[]');
	await a.goto("/#/");
	await expect(a.getByRole("button", { name: "Lasagna", exact: true })).toBeVisible();
	expect(await kept(a, "menu-lock.household")).toBe("");
});

test("a phone in another household shows and sends nothing of what it had, and keeps it aside", async () => {
	await e.goto("/#/grocery");
	await expect.poll(() => kept(e, "menu-lock.household")).toBe("mill");
	await expect(e.getByRole("heading", { name: "Plan" })).toBeVisible();
	await expect(e.getByRole("button", { name: "Lasagna", exact: true })).toHaveCount(0);
	const moved = e.getByRole("alert");
	const welcome = e.getByText("Welcome to Mill Street, Evelyn.");
	await expect(moved).toContainText("This phone is now in Mill Street.");
	await moved.getByRole("button", { name: "OK" }).click();
	await expect(moved).toHaveCount(0);
	await expect(welcome).toBeVisible();
	await e.goto("/#/grocery");
	await addExtra(e, "Matches");
	await expect.poll(() => kept(e, "menu-lock.in.mill.state")).toContain('"waiting":[]');
	await e.reload();
	await expect(row(e, "Matches")).toBeVisible();
	await expect(row(e, "Balloons")).toHaveCount(0);
	await e.goto("/#/");
	await expect(e.getByRole("heading", { name: "Plan" })).toBeVisible();
	for (const said of [moved, welcome]) await expect(said).toHaveCount(0);
	expect(await kept(e, "menu-lock.in.mill.state")).not.toMatch(/lasagna|Balloons|Ada/);
	expect(await kept(e, "menu-lock.state")).toContain("Balloons");
	const theirs = await (await e.request.get("/api/household")).text();
	expect(theirs).toContain("Matches");
	expect(theirs).not.toMatch(/lasagna|Balloons|Candles/);
	await a.goto("/#/grocery");
	await expect(row(a, "Matches")).toHaveCount(0);
});

test("the Household page says what it is called and who is in it, and a new phone needs no notice", async ({
	browser,
}) => {
	await e.getByRole("link", { name: "Household", exact: true }).click();
	await expect(e.getByRole("region", { name: "Who is in it" })).toHaveText(
		"Mill Street1 personEvelynyou",
	);
	const fresh = await phone(browser, "eve");
	await fresh.goto("/");
	await expect.poll(() => kept(fresh, "menu-lock.in.mill.state")).toContain("Matches");
	await fresh.getByRole("link", { name: "Household", exact: true }).click();
	await expect(fresh.getByRole("heading", { name: "Mill Street" })).toBeVisible();
	await expect(fresh.getByRole("alert")).toHaveCount(0);
	await fresh.context().close();
});

test("someone who is moved changes over while the app is open, with a recipe half edited", async () => {
	await e.goto("/#/recipe/hummus/edit");
	await e.getByLabel("Title").fill("Mill Hummus");
	await expect.poll(() => kept(e, "menu-lock.in.mill.draft.hummus")).toContain("Mill Hummus");
	await server.stop();
	await expect(e.getByLabel("Title")).toHaveValue("Mill Hummus");
	await restart([ada, { ...eve, household: "home" }]);
	await wake(e);
	await expect.poll(() => kept(e, "menu-lock.household")).toBe("home");
	await expect(e.getByRole("button", { name: "Lasagna", exact: true })).toHaveCount(1);
	await e.goto("/#/recipe/hummus/edit");
	await expect(e.getByLabel("Title")).toHaveValue("Hummus");
	await e.goto("/#/grocery");
	await expect(row(e, "Candles")).toBeVisible();
	await expect(row(e, "Matches")).toHaveCount(0);
	// What this phone had not sent to this household before is sent now that it is back.
	await wake(a);
	await expect(row(a, "Balloons")).toBeVisible();
	expect(await kept(e, "menu-lock.in.mill.state")).toContain("Matches");
});

test("someone who is removed keeps the last copy, and sends nothing", async () => {
	await restart([ada]);
	await wake(e);
	await expect(e.getByRole("alert")).toContainText("not on the list of people");
	await addExtra(e, "Fireworks");
	await expect(row(e, "Candles")).toBeVisible();
	await wake(a);
	await addExtra(a, "Confetti");
	await expect.poll(() => kept(a, "menu-lock.state")).toContain('"waiting":[]');
	expect(await (await a.request.get("/api/household")).text()).not.toContain("Fireworks");
	expect((await e.request.get("/api/household")).status()).toBe(403);
});
