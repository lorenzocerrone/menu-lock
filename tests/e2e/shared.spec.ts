import {
	type Browser,
	devices,
	expect,
	type Page,
	test,
	type WebSocketRoute,
} from "@playwright/test";
import { iso, open, row } from "./helpers";

// Two phones and the household's real server. One story, in order: they share one plan.
test.describe.configure({ mode: "serial" });

/** A phone of its own, whose connection can be cut and restored. */
async function phone(browser: Browser, baseURL: string | undefined) {
	const context = await browser.newContext({ ...devices["Pixel 7"], baseURL: baseURL ?? "" });
	const page = await context.newPage();
	let connected = true;
	const connections = new Set<WebSocketRoute>();
	await page.routeWebSocket(/\/api\/household(\?|$)/, (socket) => {
		if (!connected) return void socket.close();
		connections.add(socket);
		socket.connectToServer();
	});
	return {
		page,
		cut: async () => {
			connected = false;
			await Promise.all([...connections].map((socket) => socket.close()));
			connections.clear();
		},
		restore: async () => {
			connected = true;
			await page.evaluate(() => window.dispatchEvent(new Event("online")));
		},
	};
}
type Phone = Awaited<ReturnType<typeof phone>>;

let a: Phone;
let b: Phone;
test.beforeAll(async ({ browser }, { project }) => {
	a = await phone(browser, project.use.baseURL);
	b = await phone(browser, project.use.baseURL);
});
const addExtra = async (page: Page, text: string) => {
	await page.getByLabel("Add an extra").fill(text);
	await page.getByLabel("Add an extra").press("Enter");
};
const ticked = (page: Page, name: string) =>
	expect(row(page, name)).toHaveAttribute("aria-pressed", "true");

test("the first phone's plan becomes the household's, and the second one's doesn't", async () => {
	await open(a.page, "/grocery", {
		dates: { [iso(0)]: ["carbonara"], [iso(5)]: ["beef_stew_wine_olives"] },
		extras: [{ name: "Matches", quantity: null }],
	});
	await expect(row(a.page, "Matches")).toBeVisible();
	await open(b.page, "/", { dates: { [iso(1)]: ["lasagna"] } });
	await expect(
		b.page.getByRole("button", { name: "Spaghetti Carbonara", exact: true }),
	).toBeVisible();
	await expect(b.page.getByRole("button", { name: "Lasagna", exact: true })).toHaveCount(0);
});

test("a tick, an extra and a meal on one phone show on the other", async () => {
	await b.page.getByRole("link", { name: /^Grocery/ }).click();
	await row(a.page, "Spaghetti").click();
	await ticked(b.page, "Spaghetti");
	await addExtra(b.page, "Candles");
	await expect(row(a.page, "Candles")).toBeVisible();
	await b.page.getByRole("link", { name: "Plan", exact: true }).click();
	await a.page.getByRole("link", { name: "Plan", exact: true }).click();
	await b.page.getByRole("button", { name: "Spaghetti Carbonara", exact: true }).click();
	await b.page.getByRole("button", { name: "More servings" }).click();
	await b.page.getByRole("button", { name: "Close" }).click();
	await expect(a.page.getByRole("button", { name: /^Spaghetti Carbonara serves/ })).toBeVisible();
	for (const { page } of [a, b]) await page.getByRole("link", { name: /^Grocery/ }).click();
});

test("each phone keeps its own days, and the other's ticks survive them", async () => {
	await a.page.getByRole("button", { name: "Today", exact: true }).click();
	await expect(row(a.page, "Stewing beef")).toHaveCount(0);
	await row(b.page, "Stewing beef").click();
	await ticked(b.page, "Stewing beef");
	await addExtra(a.page, "Matches"); // a change from the phone that doesn't show the beef
	await expect(row(b.page, "Matches")).toBeVisible();
	await ticked(b.page, "Stewing beef");
	await a.page.getByRole("button", { name: "All planned" }).click();
	await ticked(a.page, "Stewing beef");
});

test("changes made without a connection arrive later, and both phones agree", async () => {
	await a.cut();
	await row(a.page, "Matches").click();
	await expect(row(a.page, "Matches")).toHaveCount(0);
	await addExtra(a.page, "Glue");
	await expect(a.page.getByRole("banner").getByRole("status")).toHaveText("offline · 2 to send");
	await b.page.getByRole("button", { name: "Remove Candles" }).click();
	await addExtra(b.page, "Sponges");

	await a.page.reload(); // even when the app was closed in between
	await expect(row(a.page, "Matches")).toHaveCount(0);
	await expect(row(a.page, "Glue")).toBeVisible();
	await expect(row(b.page, "Glue")).toHaveCount(0);

	await a.restore();
	for (const { page } of [a, b]) {
		await expect(row(page, "Matches")).toHaveCount(0);
		await expect(row(page, "Glue")).toBeVisible();
		await expect(row(page, "Sponges")).toBeVisible();
		await expect(row(page, "Candles")).toHaveCount(0);
		await expect(page.getByRole("banner").getByRole("status")).toHaveCount(0);
	}
});

test("a phone that is new to the household gets everything", async ({ browser }, { project }) => {
	const c = await phone(browser, project.use.baseURL);
	await open(c.page, "/grocery");
	await expect(row(c.page, "Glue")).toBeVisible();
	await expect(row(c.page, "Matches")).toHaveCount(0);
});

test("a purchase is saved with its date, and undo removes it", async () => {
	const history = async (): Promise<{ name: string; date: string }[]> =>
		(await a.page.request.get("/api/purchases")).json();
	const named = async (name: string) =>
		(await history()).filter((p) => p.name === name).map((p) => p.date);
	expect(await named("Matches")).not.toEqual([]); // bought offline, two tests ago
	await row(a.page, "Glue").click();
	await expect(row(b.page, "Glue")).toHaveCount(0);
	expect(await named("Glue")).toEqual([iso(0)]);
	await a.page.getByRole("button", { name: "Undo" }).click();
	await expect(row(b.page, "Glue")).toBeVisible();
	expect(await named("Glue")).toEqual([]);

	await b.page.getByRole("button", { name: "Have it: Glue" }).click();
	await expect(row(a.page, "Glue")).toHaveCount(0);
	expect(await named("Glue")).toEqual([]);
	// The other phone's purchase: a tap on the struck-through line takes it back too.
	await row(a.page, "Red wine").click();
	await ticked(b.page, "Red wine");
	expect(await named("Red wine")).toEqual([iso(0)]);
	await row(b.page, "Red wine").click();
	await expect(row(a.page, "Red wine")).toHaveAttribute("aria-pressed", "false");
	expect(await named("Red wine")).toEqual([]);
});

test("a meal an AI app adds shows on both phones without touching them", async () => {
	for (const { page } of [a, b]) await page.goto("/#/");
	const pesto = ({ page }: Phone) =>
		page.getByRole("button", { name: /^Pasta with Pesto serves 3/ });
	await expect(pesto(a)).toHaveCount(0);
	const meals = [{ recipe: "pasta_pesto", day: "tomorrow", servings: 3 }];
	const params = { name: "add_meals", arguments: { meals } };
	const response = await a.page.request.post("/api/mcp", {
		data: { jsonrpc: "2.0", id: 1, method: "tools/call", params },
	});
	expect(await response.text()).toContain("Added: Pasta with Pesto, serves 3");
	for (const phone of [a, b]) await expect(pesto(phone)).toBeVisible();
});

/** What an AI app is told when it uses a tool. */
async function use(name: string, args: object): Promise<string> {
	const response = await a.page.request.post("/api/mcp", {
		data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
	});
	return (await response.json()).result.content[0].text;
}

test("a recipe changed for good through an AI app changes on both phones, and back", async () => {
	await a.page.goto("/#/recipe/hummus");
	await b.page.goto("/#/recipes");
	const text = await use("get_recipe", { recipe: "hummus", to_change: true });
	const recipe = JSON.parse(text.slice(text.lastIndexOf("\n") + 1));
	const changed = { ...recipe, title: "Our Hummus", servings: recipe.servings + 1 };
	expect(await use("change_recipe", { version: 0, recipe: changed })).toContain("Saved Our Hummus");
	const title = ({ page }: Phone) => page.getByRole("heading", { name: "Our Hummus" });
	for (const phone of [a, b]) await expect(title(phone)).toBeVisible();

	// Its page says so, and what was changed.
	const mark = a.page.getByRole("button", { name: /^Your version changed by/ });
	await mark.click();
	const sheet = a.page.getByRole("dialog");
	await expect(sheet.getByText("title Hummus → Our Hummus")).toBeVisible();
	await expect(sheet.getByText("The original")).toBeVisible();
	await a.page.keyboard.press("Escape");

	// It is on the phone: there after a restart, before the server has said anything.
	await b.page.route("**/api/**", (route) => route.abort());
	let cut = true;
	await b.page.routeWebSocket("**/api/household*", (socket) => {
		if (cut) socket.close();
		else socket.connectToServer();
	});
	await b.page.reload();
	await expect(title(b)).toBeVisible();
	// `unrouteAll` leaves the socket's route in place.
	cut = false;
	await b.page.unrouteAll();
	await b.page.reload();

	expect(await use("restore_recipe", { recipe: "hummus", version: 0 })).toContain("Back to the");
	await expect(a.page.getByRole("heading", { name: "Hummus", exact: true })).toBeVisible();
	await expect(a.page.getByRole("button", { name: /^The original again/ })).toBeVisible();
});

test("a recipe added through an AI app can be planned and shopped for, and goes when it is hidden", async () => {
	const recipe = {
		title: "Seitan Tacos",
		author: "Ada",
		servings: 2,
		ingredients: [{ ingredient: "seitan", amount: 300, unit: "g" }],
		steps: ["Fold."],
	};
	const seitan = { key: "seitan", name: "Seitan", unit: "g", aisle: "Pantry" };
	await a.page.goto("/#/recipes");
	await b.page.goto("/#/recipes");
	expect(await use("add_recipe", { recipe, new_ingredients: [seitan] })).toContain("Saved");
	const card = ({ page }: Phone) => page.getByRole("heading", { name: "Seitan Tacos" });
	for (const phone of [a, b]) await expect(card(phone)).toBeVisible();

	// Planned on the phone, like any other.
	await a.page.goto("/#/");
	await a.page
		.getByRole("button", { name: /^Add a meal on/ })
		.first()
		.click();
	await a.page
		.getByRole("dialog")
		.getByRole("button", { name: /^Seitan Tacos/ })
		.click();
	await b.page.goto("/#/grocery");
	await expect(row(b.page, "Seitan")).toContainText("300 g");
	await row(b.page, "Seitan").click();
	await expect(row(b.page, "Seitan")).toHaveAttribute("aria-pressed", "true");

	expect(await use("hide_recipe", { recipe: "Seitan Tacos" })).toContain("it stays there");
	await expect(row(b.page, "Seitan")).toHaveAttribute("aria-pressed", "true");
	await b.page.goto("/#/recipes");
	await expect(b.page.getByRole("heading", { name: "Hummus" })).toBeVisible();
	await expect(card(b)).toHaveCount(0);
});

test("what is cooked on one phone is followed on the other, also after a break", async () => {
	await open(a.page, "/recipe/lasagna");
	await a.page.getByRole("button", { name: "Cook", exact: true }).click();
	await open(b.page, "/");
	await b.page.getByRole("link", { name: /^Lasagna · getting ready/ }).click();
	await b.page.getByRole("button", { name: "Start cooking" }).click();
	await expect(a.page.getByText(/^Step 1 ·/)).toBeVisible();
	await a.cut();
	await a.page.getByRole("button", { name: "Finely chop the onion: done" }).click();
	await a.page.getByRole("button", { name: "Soften the vegetables: Start 10:00" }).click();
	await b.page.getByRole("button", { name: "Grate the parmesan: done" }).click();
	await expect(b.page.getByText(/^Step 1 ·/)).toBeVisible();
	await a.restore();
	for (const { page } of [a, b]) {
		await expect(page.getByRole("img", { name: "2 of 12 done" })).toBeVisible();
		await expect(page.getByRole("timer", { name: /^Soften the vegetables/ })).toBeVisible();
	}
});

test("a recipe deleted on one phone goes from both, and comes back; so does an older version", async () => {
	const card = ({ page }: Phone) => page.getByRole("heading", { name: "Tiramisù" });
	await b.page.goto("/#/recipes");
	await a.page.goto("/#/recipes");
	await card(a).click();
	const remove = async () => {
		await a.page.getByRole("button", { name: "Delete", exact: true }).click();
		await a.page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
		await expect(card(b)).toHaveCount(0);
	};
	await remove();
	await expect(a.page).toHaveURL(/#\/recipes$/);
	await a.page.getByRole("button", { name: "Undo" }).click();
	for (const phone of [a, b]) await expect(card(phone)).toBeVisible();

	await card(a).click();
	await remove();
	await b.page.getByRole("link", { name: "Household", exact: true }).click();
	await b.page.getByRole("link", { name: /^Deleted recipes/ }).click();
	await b.page.getByRole("button", { name: "Bring back Tiramisù" }).click();
	await expect(card(a)).toBeVisible();

	await card(a).click();
	const text = await use("get_recipe", { recipe: "tiramisu", to_change: true });
	const recipe = JSON.parse(text.slice(text.lastIndexOf("\n") + 1));
	await use("change_recipe", { version: 4, recipe: { ...recipe, title: "Our Tiramisù" } });
	await a.page.getByRole("button", { name: /^Your version/ }).click();
	const back = a.page.getByRole("dialog").getByRole("button", { name: "Go back to this" });
	// Two of the versions before are the deleted ones, which it doesn't go back to this way.
	await expect(back).toHaveCount(3);
	await back.last().click();
	await expect(
		a.page.getByRole("dialog").getByText("Back to the original: title Our Tiramisù → Tiramisù"),
	).toBeVisible();
});

test("several recipes are deleted at once, and come back at once", async () => {
	const card = ({ page }: Phone, name: string) => page.getByRole("heading", { name, exact: true });
	for (const { page } of [a, b]) await page.goto("/#/recipes");
	await a.page.getByRole("button", { name: "Select", exact: true }).click();
	const remove = a.page.getByRole("button", { name: /^Delete \d+ recipe/ });
	await expect(remove).toBeDisabled();
	await card(a, "Lasagna").click();
	await card(a, "Affogato").click();
	await a.page.getByLabel("Search recipes").fill("Hummus"); // what is selected stays selected
	await a.page.getByRole("button", { name: "Select all 1" }).click();
	await expect(a.page.getByRole("heading", { name: "3 selected" })).toBeVisible();
	await card(a, "Hummus").click();
	await a.page.getByLabel("Search recipes").fill("");
	await expect(remove).toHaveText("Delete 2 recipes");
	await remove.click();
	for (const phone of [a, b]) {
		for (const name of ["Lasagna", "Affogato"]) await expect(card(phone, name)).toHaveCount(0);
		await expect(card(phone, "Hummus")).toBeVisible();
	}
	await a.page.getByRole("button", { name: "Undo" }).click();
	for (const phone of [a, b])
		for (const name of ["Lasagna", "Affogato"]) await expect(card(phone, name)).toBeVisible();
});

test("a recipe edited on one phone shows on the other, and two edits don't overwrite each other", async () => {
	const title = ({ page }: Phone, name: string) => page.getByRole("heading", { name, exact: true });
	const edit = async ({ page }: Phone) => {
		await page.goto("/#/recipe/hummus");
		await page.getByRole("link", { name: "Edit", exact: true }).click();
	};
	const save = ({ page }: Phone) => page.getByRole("button", { name: "Save for everyone" });
	await edit(a);
	await a.page.getByLabel("Title").fill("Green Hummus");
	await b.page.goto("/#/recipe/hummus");
	await save(a).click();
	for (const phone of [a, b]) await expect(title(phone, "Green Hummus")).toBeVisible();
	await a.page.getByRole("button", { name: /^Your version/ }).click();
	await expect(a.page.getByRole("dialog")).toContainText("title Hummus → Green Hummus");
	await a.page.keyboard.press("Escape");

	// Both start from the same version. Who saves second is told, and chooses.
	await edit(a);
	await edit(b);
	await b.page.getByLabel("Cuisine").fill("Ours");
	await a.page.getByLabel("Title").fill("Red Hummus");
	await save(a).click();
	await expect(title(a, "Red Hummus")).toBeVisible();
	await expect(b.page.getByRole("article").getByRole("status")).toContainText("meanwhile");
	await save(b).click();
	const sheet = b.page.getByRole("dialog");
	await expect(sheet).toContainText("title Green Hummus → Red Hummus");
	await expect(sheet).toContainText("→ Ours");
	await sheet.getByRole("button", { name: "Start again from the new version" }).click();
	await expect(b.page.getByLabel("Title")).toHaveValue("Red Hummus");
	await expect(b.page.getByLabel("Cuisine")).not.toHaveValue("Ours");

	await edit(a);
	await b.page.getByLabel("Title").fill("Blue Hummus");
	// One that was opened but not touched follows the other phone.
	await save(b).click();
	await expect(a.page.getByLabel("Title")).toHaveValue("Blue Hummus");

	await edit(b);
	await b.page.getByLabel("Title").fill("Their Hummus");
	await a.page.getByLabel("Title").fill("Our Hummus");
	await save(a).click();
	await save(b).click();
	await sheet.getByRole("button", { name: "Save mine instead" }).click();
	for (const phone of [a, b]) await expect(title(phone, "Their Hummus")).toBeVisible();
});

test("a recipe made on one phone, with a new ingredient, is there on the other to plan and shop for", async () => {
	const sheet = a.page.getByRole("dialog");
	const add = async (name: string, amount: string) => {
		await sheet.getByLabel("How much, for 4").fill(amount);
		await sheet.getByRole("button", { name: "Done" }).click();
		await expect(a.page.getByRole("list", { name: "Ingredients" })).toContainText(name);
	};
	await b.page.goto("/#/recipes");
	await a.page.goto("/#/recipes");
	await a.page.getByRole("link", { name: "+ New recipe" }).click();
	await expect(a.page.getByLabel("Whose recipe")).toHaveValue("Ada"); // who is signed in
	await a.page.getByLabel("Title").fill("Nduja Toast");
	await a.page.getByRole("button", { name: "+ Ingredient" }).click();
	await sheet.getByLabel("Add an ingredient").fill("nduja");
	await sheet.getByRole("button", { name: "New: “Nduja”" }).click();
	await sheet.getByRole("button", { name: "grams" }).click();
	await sheet.getByRole("button", { name: "Meat", exact: true }).click();
	await sheet.getByRole("button", { name: "Add Nduja" }).click();
	await add("Nduja", "80");
	await a.page.getByRole("button", { name: "+ Step" }).click();
	await sheet.getByLabel("What to do").fill("Spread it.");
	await sheet.getByRole("button", { name: "Nduja" }).click();
	await sheet.getByRole("button", { name: "Done" }).click();
	await a.page.getByRole("button", { name: "Save for everyone" }).click();

	// It opens, and says whose it is; the other phone has it too.
	await expect(a.page).toHaveURL(/#\/recipe\/nduja_toast-[a-z0-9]{4}$/);
	await expect(a.page.getByRole("button", { name: /^Your recipe added by Ada/ })).toBeVisible();
	await b.page.getByRole("heading", { name: "Nduja Toast" }).click();
	await b.page.getByRole("button", { name: "Add to week" }).click();
	await b.page
		.getByRole("dialog")
		.getByRole("button", { name: /^Today/ })
		.click();
	await b.page.goto("/#/grocery");
	await expect(row(b.page, "Nduja")).toContainText("80 g");

	// Its ingredient is one like any other now, also for a recipe that is there already.
	await a.page.getByRole("link", { name: "Edit", exact: true }).click();
	await a.page.getByRole("button", { name: "+ Ingredient" }).click();
	await sheet.getByLabel("Add an ingredient").fill("nduj");
	await expect(sheet.getByRole("button", { name: /^Nduja/ })).toBeVisible();
	await sheet.getByLabel("Add an ingredient").fill("friselle");
	await sheet.getByRole("button", { name: "New: “Friselle”" }).click();
	await sheet.getByRole("button", { name: "pieces" }).click();
	await sheet.getByRole("button", { name: "Bakery" }).click();
	await sheet.getByRole("button", { name: "Add Friselle" }).click();
	await add("Friselle", "4");
	await a.page.getByRole("button", { name: "Save for everyone" }).click();
	await expect(row(b.page, "Friselle")).toContainText("4");
});

test("a heart shows on the other phone, by name, also when it was given without a connection", async () => {
	const card = (page: Page) =>
		page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Hummus" }) });
	const heart = a.page.getByRole("button", { name: "I like this" });
	await b.page.goto("/#/recipes");
	await a.page.goto("/#/recipe/hummus");
	await heart.click();
	await expect(heart).toHaveAttribute("aria-pressed", "true");
	await expect(a.page.getByText("Liked by Ada")).toBeVisible();
	await expect(card(b.page)).toContainText("Liked by Ada");

	await a.cut();
	await heart.click();
	await expect(a.page.getByText("Liked by")).toHaveCount(0);
	await a.page.reload(); // the phone keeps it, and whose it is
	await expect(heart).toHaveAttribute("aria-pressed", "false");
	await expect(card(b.page)).toContainText("Liked by Ada");
	await a.restore();
	await expect(card(b.page)).not.toContainText("Liked by");
});

test("a reset empties both phones, and drops what one of them changed without a connection", async () => {
	for (const { page } of [a, b]) {
		await page.goto("/#/grocery");
		await addExtra(page, "Balloons");
	}
	await a.cut();
	await addExtra(a.page, "Fireworks");
	await expect(a.page.getByRole("banner").getByRole("status")).toHaveText("offline · 1 to send");

	await b.page.getByRole("link", { name: "Household", exact: true }).click();
	await b.page.getByRole("button", { name: "Reset…" }).click();
	const sheet = b.page.getByRole("dialog");
	await expect(sheet).toContainText(/Kept: \d+ meals? cooked and \d+ things? bought/);
	const reset = sheet.getByRole("button", { name: "Reset", exact: true });
	await expect(reset).toBeDisabled();
	await sheet.getByLabel("Type RESET to go on").fill("reset");
	await reset.click();
	await expect(b.page.getByTestId("toast")).toHaveText("Everything was reset");
	await expect(b.page.getByRole("alert")).toHaveCount(0);

	await expect(row(a.page, "Fireworks")).toBeVisible();
	await a.restore();
	await expect(a.page.getByRole("alert")).toContainText("1 change made on this phone");
	await a.page.reload(); // it stays until it was seen
	await a.page.getByRole("alert").getByRole("button", { name: "OK" }).click();
	await expect(a.page.getByRole("alert")).toHaveCount(0);
	await b.page.goto("/#/grocery");
	for (const { page } of [a, b])
		for (const name of ["Balloons", "Fireworks"]) await expect(row(page, name)).toHaveCount(0);
	await addExtra(a.page, "Confetti"); // and it goes on from there
	await expect(row(b.page, "Confetti")).toBeVisible();
});

test("the history is deleted without touching the list", async () => {
	await row(b.page, "Confetti").click();
	await addExtra(b.page, "Streamers");
	await expect
		.poll(async () => (await b.page.request.get("/api/purchases")).json())
		.not.toEqual([]);
	await b.page.getByRole("link", { name: "Household", exact: true }).click();
	await b.page.getByRole("button", { name: "Delete history…" }).click();
	const sheet = b.page.getByRole("dialog");
	await expect(sheet).toContainText(/Things bought[1-9]/);
	await sheet.getByLabel("Type DELETE to go on").fill("DELETE");
	await sheet.getByRole("button", { name: "Delete", exact: true }).click();
	await expect(b.page.getByTestId("toast")).toHaveText("The history was deleted");
	for (const what of ["purchases", "history"])
		expect(await (await b.page.request.get(`/api/${what}`)).json()).toEqual([]);
	await expect(row(a.page, "Streamers")).toBeVisible();
});
