import { expect, test } from "@playwright/test";
import { iso, open, row } from "./helpers";

// The core flows of REWRITE_PLAN §8, phase 3.

test("1. recipe filters live in the address and survive a reload and a visit to a recipe", async ({
	page,
}) => {
	await open(page, "/recipes");
	await expect(page.getByText("39 of 39")).toBeVisible();

	await page.getByRole("button", { name: "Filters" }).click();
	await page.getByRole("button", { name: /^vegetarian, \d+ recipes?$/ }).click();
	await page.getByRole("button", { name: /^≤20 min, \d+ recipes?$/ }).click();
	await page.getByRole("button", { name: "Show 11 recipes" }).click();

	await expect(page).toHaveURL(/diet=veg/);
	await expect(page).toHaveURL(/time=20/);
	await expect(page.getByText("11 of 39")).toBeVisible();
	await expect(page.getByRole("button", { name: "Filters · 2" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "Spaghetti Carbonara" })).toHaveCount(0);

	await page.reload();
	await expect(page.getByText("11 of 39")).toBeVisible();
	await expect(page.getByRole("button", { name: "Remove filter vegetarian" })).toBeVisible();

	await page.getByRole("link", { name: /Fennel and Orange Salad/ }).click();
	await expect(page.getByRole("heading", { name: "Fennel and Orange Salad" })).toBeVisible();
	await page.getByRole("button", { name: "‹ Back" }).click();
	await expect(page.getByText("11 of 39")).toBeVisible();

	await page.getByRole("button", { name: "Remove filter vegetarian" }).click();
	await expect(page).not.toHaveURL(/diet=/);
	await page.getByLabel("Search recipes").fill("fennel"); // 15 minutes, so within the ≤20 min filter
	await expect(page.getByText("1 of 39")).toBeVisible();
	await expect(page).toHaveURL(/q=fennel/);
});

test("1b. recipes are put in order by who likes them, or by when they were last cooked", async ({
	page,
}) => {
	const all = page.getByRole("main").getByRole("listitem").getByRole("heading");
	await open(
		page,
		"/recipes",
		{ dates: { [iso(-3)]: ["affogato"], [iso(1)]: ["hummus"] } },
		{
			hearts: { tiramisu: ["ada"], lasagna: ["ada", "bob"], hummus: ["gone"] },
			people: { ada: "Ada", bob: "Bob" },
			cooked: { lasagna: "2025-10-06", affogato: "2025-10-06" },
		},
	);
	await expect(all.first()).toHaveText("Affogato");
	await page.getByRole("button", { name: "Filters" }).click();
	await page.getByRole("button", { name: "liked first" }).click();
	await page.getByRole("button", { name: "Show 39 recipes" }).click();
	await expect(all.nth(0)).toHaveText("Lasagna");
	await expect(all.nth(1)).toHaveText(/^Tiramis/);
	await expect(all.nth(2)).toHaveText("Affogato");

	await page.getByRole("button", { name: "Filters · 1" }).click();
	await page.getByRole("button", { name: "not cooked lately" }).click();
	await page.getByRole("button", { name: "Show 39 recipes" }).click();
	await expect(page).toHaveURL(/sort=longest/);
	await expect(all.nth(36)).toHaveText("Lasagna");
	await expect(all.nth(37)).toHaveText("Affogato"); // three days ago
	await expect(all.nth(38)).toHaveText("Hummus"); // tomorrow
	await expect(page.getByText("last cooked Mon 6 Oct 2025")).toBeVisible();
	await page.getByRole("button", { name: "Remove filter not cooked lately" }).click();
	await expect(all.first()).toHaveText("Affogato");
});

test("2. a recipe rescales with its servings and is added to the week at them", async ({
	page,
}) => {
	await open(page, "/recipe/beef_stew_wine_olives");
	await expect(page.getByRole("heading", { name: "Beef Stew with Wine and Olives" })).toBeVisible();
	await expect(page.getByRole("navigation", { name: "Sections" })).toBeHidden();
	const ingredients = page.getByRole("list", { name: "Ingredients" });
	const garlic = ingredients.getByRole("listitem").filter({ hasText: "Garlic" });
	const salt = ingredients.getByRole("listitem").filter({ hasText: /^Salt/ });
	await expect(garlic).toContainText("2 cloves");
	await expect(salt).toContainText("to taste");

	await page.getByRole("button", { name: "More servings" }).click();
	await page.getByRole("button", { name: "More servings" }).click();
	await expect(garlic).toContainText("3 cloves");
	await expect(salt).toContainText("to taste");
	await page.getByRole("button", { name: "Fewer servings" }).click();
	await expect(garlic).toContainText("2.5 cloves");

	const step = page.getByRole("button", { name: /Stir in the tomato paste/ });
	await step.click();
	await expect(step).toHaveAttribute("aria-pressed", "true");

	await page.getByRole("button", { name: "Add to week" }).click();
	await page.getByRole("button", { name: /^Tomorrow/ }).click();
	await expect(page.getByTestId("toast")).toHaveText("Added to tomorrow · serves 5");

	await page.getByRole("button", { name: "Add to week" }).click();
	await expect(page.getByRole("button", { name: "Tomorrow 1 meal" })).toBeVisible();
	await page.getByRole("button", { name: "Close" }).click();
	await page.goto(page.url().replace("#/recipe/beef_stew_wine_olives", "#/"));
	await expect(page.getByRole("button", { name: /^Beef Stew.*serves 5/ })).toBeVisible();
});

test("an unknown recipe has a friendly way back", async ({ page }) => {
	await open(page, "/recipe/no_such_dish");
	await expect(page.getByRole("heading", { name: "No such recipe" })).toBeVisible();
	await page.getByRole("link", { name: "‹ All recipes" }).click();
	await expect(page.getByText("39 of 39")).toBeVisible();
});

test("3. the planner adds a meal, changes servings, moves, reorders and removes", async ({
	page,
}) => {
	await open(page, "/");
	const today = page.getByRole("region", { name: /./ }).first();
	await expect(today).toContainText("Nothing pinned yet");
	await expect(page.getByRole("button", { name: "Clear plan" })).toBeDisabled();

	// Add two meals to today through the picker, using its search and its filters.
	await today.getByRole("button", { name: /Add a meal/ }).click();
	await page.getByRole("dialog").getByLabel("Search recipes").fill("carbonara");
	await page
		.getByRole("dialog")
		.getByRole("button", { name: /Spaghetti Carbonara/ })
		.click();
	await expect(page.getByTestId("toast")).toHaveText("Added to today");
	await today.getByRole("button", { name: /Add a meal/ }).click();
	await page.getByRole("dialog").getByRole("button", { name: "Filters" }).click();
	await page
		.getByRole("dialog")
		.getByRole("button", { name: /^Greek, \d+ recipes?$/ })
		.click();
	await page
		.getByRole("dialog")
		.getByRole("button", { name: /Tzatziki/ })
		.click();
	await expect(today.getByRole("listitem")).toHaveText([/Spaghetti Carbonara/, /Tzatziki/]);
	await expect(page.getByText(/^2 meals( ·|$)/)).toBeVisible();

	// Servings: shown on the meal only when they differ from the recipe's own.
	await today.getByRole("button", { name: "Spaghetti Carbonara", exact: true }).click();
	await page.getByRole("button", { name: "More servings" }).click();
	await page.getByRole("button", { name: "Close" }).click();
	await expect(today.getByRole("listitem").first()).toContainText("serves 5");

	// Reorder within the day.
	await today.getByRole("button", { name: /^Spaghetti Carbonara/ }).click();
	await expect(page.getByRole("button", { name: /^Move up/ })).toBeDisabled();
	await page.getByRole("button", { name: /^Move down/ }).click();
	await expect(page.getByRole("button", { name: /^Move down/ })).toBeDisabled();
	await page.getByRole("button", { name: "Close" }).click();
	await expect(today.getByRole("listitem")).toHaveText([/Tzatziki/, /Spaghetti Carbonara/]);

	// Move to another day: its own day is not offered.
	await today.getByRole("button", { name: /^Spaghetti Carbonara/ }).click();
	await page.getByRole("button", { name: /^Move to…/ }).click();
	await expect(page.getByRole("dialog").getByRole("button", { name: /^Today/ })).toHaveCount(0);
	await page
		.getByRole("dialog")
		.getByRole("button", { name: /^Tomorrow/ })
		.click();
	await expect(page.getByTestId("toast")).toHaveText("Moved to tomorrow");
	const tomorrow = page.getByRole("region").nth(1);
	await expect(tomorrow).toContainText("Tomorrow");
	await expect(tomorrow.getByRole("listitem")).toHaveText([/Spaghetti Carbonara.*serves 5/]);

	// View recipe, come back, remove.
	await tomorrow.getByRole("button", { name: /^Spaghetti Carbonara/ }).click();
	await page.getByRole("link", { name: /^View recipe/ }).click();
	await expect(page.getByRole("heading", { name: "Spaghetti Carbonara" })).toBeVisible();
	await page.getByRole("button", { name: "‹ Back" }).click();
	await page
		.getByRole("region")
		.nth(1)
		.getByRole("button", { name: /^Spaghetti Carbonara/ })
		.click();
	await page.getByRole("button", { name: "Remove" }).click();
	await expect(page.getByText(/^1 meal( ·|$)/)).toBeVisible();

	// An empty day is one row that opens the picker.
	await page
		.getByRole("button", { name: /^Add a meal on/ })
		.nth(2)
		.click();
	await page
		.getByRole("dialog")
		.getByRole("button", { name: /Saffron Risotto/ })
		.click();
	await expect(page.getByText(/^2 meals( ·|$)/)).toBeVisible();
});

test("a meal says what is left to buy, and its stub opens the shopping for it", async ({
	page,
}) => {
	// The stew needs 1 onion (150 g); the lasagna, later, more of it.
	await open(page, "/", {
		dates: { [iso(0)]: ["beef_stew_wine_olives"], [iso(3)]: ["lasagna"] },
		extras: [{ name: "onion", amount: 100, unit: "g" }],
	});
	const stub = page.getByRole("button", { name: /for Beef Stew/ });
	const dialog = page.getByRole("dialog");
	const lines = dialog.getByRole("list", { name: "Shopping for this meal" }).getByRole("listitem");
	await expect(stub).toHaveText("14to buy");
	await stub.click();
	await expect(dialog.getByText("Today · 14 of 14 to buy")).toBeVisible();
	const onion = dialog.getByRole("button", { name: /^(✓ )?Onion/ });
	await expect(onion).toContainText("150 g");
	await expect(onion).toContainText("400 g on the list");

	// Bought for today: struck through here and last, and still on the list for the lasagna.
	await onion.click();
	await expect(onion).toHaveAttribute("aria-pressed", "true");
	await expect(lines.last()).toContainText("Onion");
	await dialog.getByRole("button", { name: "Have it: Salt" }).click();
	await expect(dialog.getByText("Today · 12 of 14 to buy")).toBeVisible();
	await dialog.getByRole("link", { name: "Grocery list" }).click();
	await expect(row(page, "Onion")).toHaveAttribute("aria-pressed", "false");
	await expect(row(page, "Onion")).toContainText("400 g");

	// Everything else: stamped. A reload keeps it, and a tap brings a line back.
	await page.getByRole("link", { name: "Plan", exact: true }).click();
	await stub.click();
	for (let left = 12; left > 0; left--) {
		await expect(dialog.getByText(`${left} of 14 to buy`)).toBeVisible();
		await lines.first().getByRole("button").first().click();
	}
	await expect(dialog.getByText("Today · all bought")).toBeVisible();
	await dialog.getByRole("button", { name: "Close" }).click();
	await expect(stub).toHaveAccessibleName(/^all bought for/);
	await page.reload();
	await stub.click();
	await onion.click();
	await expect(dialog.getByText("Today · 1 of 14 to buy")).toBeVisible();

	// The same meal, the other sheet.
	await dialog.getByRole("button", { name: "Open the meal" }).click();
	await expect(dialog.getByRole("group", { name: "Servings" })).toBeVisible();
});

test("a recipe says when it is planned, on its card and in the picker", async ({ page }) => {
	await open(page, "/recipes", { dates: { [iso(0)]: ["carbonara"], [iso(2)]: ["carbonara"] } });
	const card = page.getByRole("listitem").filter({ hasText: "Spaghetti Carbonara" });
	await expect(card.locator(".tape")).toHaveText("today +1");
	await expect(card.getByRole("link")).toHaveAccessibleName(/planned: today \+1/);
	await expect(page.locator(".tape-label")).toHaveCount(1);
	await page.getByRole("link", { name: "Plan", exact: true }).click();
	await page
		.getByRole("button", { name: /^Add a meal on/ })
		.nth(1)
		.click();
	await expect(
		page.getByRole("dialog").getByRole("button", { name: /Spaghetti Carbonara/ }),
	).toContainText("today +1");
});

test("the planner clears meals only or everything", async ({ page }) => {
	const plan = {
		dates: { [iso(0)]: ["carbonara"] },
		extras: [{ name: "Matches", quantity: null }],
	};
	await open(page, "/", plan);
	await page.getByRole("button", { name: "Clear plan" }).click();
	await page.getByRole("button", { name: /^Meals only/ }).click();
	await expect(page.getByText(/^0 meals( ·|$)/)).toBeVisible();
	await expect(page.getByRole("button", { name: "Clear plan" })).toBeEnabled(); // the extra is still there
	await page.getByRole("button", { name: "Clear plan" }).click();
	await page.getByRole("button", { name: "Everything" }).click();
	await expect(page.getByRole("button", { name: "Clear plan" })).toBeDisabled();
});

test("a meal is dragged to another day", async ({ page, isMobile }) => {
	test.skip(isMobile, "dragging with a mouse");
	await open(page, "/", { dates: { [iso(0)]: ["carbonara", "tzatziki"] } });
	const handle = page.getByRole("button", { name: "Move Spaghetti Carbonara" });
	const target = page.getByRole("button", { name: /^Add a meal on/ }).nth(2); // the first empty day's row
	const from = await handle.boundingBox();
	const to = await target.boundingBox();
	if (!from || !to) throw new Error("nothing to drag");
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(from.x + from.width / 2, from.y + 20, { steps: 5 });
	await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 15 });
	await page.mouse.up();
	await expect(page.getByTestId("toast")).toContainText("Moved to");
	await expect(page.getByRole("region").first().getByRole("listitem")).toHaveText([/Tzatziki/]);
	await expect(page.getByRole("region").nth(1).getByRole("listitem")).toHaveText([
		/Spaghetti Carbonara/,
	]);
});

test("a meal is reordered with the keyboard", async ({ page, isMobile }) => {
	test.skip(isMobile, "needs a keyboard");
	await open(page, "/", { dates: { [iso(0)]: ["carbonara", "tzatziki"] } });
	await page.getByRole("button", { name: "Move Spaghetti Carbonara" }).focus();
	// dnd-kit measures between key presses, so give it a frame each time.
	await page.keyboard.press("Space");
	await page.waitForTimeout(150);
	await page.keyboard.press("ArrowDown");
	await page.waitForTimeout(150);
	await page.keyboard.press("Space");
	await expect(page.getByRole("region").first().getByRole("listitem")).toHaveText([
		/Tzatziki/,
		/Spaghetti Carbonara/,
	]);
});

test("4. the grocery list sums in shopping units", async ({ page }) => {
	// Beef Stew with Wine and Olives (serves 4): 1 onion, 2 cloves garlic, 3 tbsp olive oil, 250 ml red wine, 800 g beef…
	await open(page, "/grocery", {
		dates: { [iso(0)]: ["beef_stew_wine_olives"] },
		extras: [
			{ name: "onion", amount: 100, unit: "g" },
			{ name: "olive_oil", amount: 1, unit: "tbsp" },
			{ name: "chopped_tomatoes", amount: 400, unit: "g" },
			{ name: "Toilet paper", quantity: "1 pack" },
		],
	});
	await expect(row(page, "Onion")).toContainText("250 g"); // 1 onion (150 g) + 100 g
	await expect(row(page, "Onion")).toContainText("Beef Stew with Wine and Olives, extra");
	await expect(row(page, "Garlic")).toContainText("8 g"); // 2 cloves
	await expect(row(page, "Olive oil")).toContainText("60 ml"); // 3 tbsp + 1 tbsp
	await expect(row(page, "Chopped tomatoes")).toContainText("1 can"); // 400 g
	await expect(row(page, "Red wine")).toContainText("250 ml");
	await expect(row(page, "Salt")).toContainText("to taste");
	await expect(row(page, "Toilet paper")).toContainText("1 pack");
	await expect(page.getByRole("region", { name: "Household" })).toContainText("Toilet paper");
	await expect(page.getByText("resolved from 1 meal")).toBeVisible();

	// Twice the servings: twice the recipe's part, the extras unchanged.
	await open(page, "/grocery", {
		dates: { [iso(0)]: [{ recipe: "beef_stew_wine_olives", servings: 8 }] },
		extras: [{ name: "onion", amount: 100, unit: "g" }],
	});
	await page.reload();
	await expect(row(page, "Onion")).toContainText("400 g");
	await expect(row(page, "Stewing beef")).toContainText("1.6 kg");
});

test("the receipt opens into its meals, and each into the meal", async ({ page }) => {
	await open(page, "/grocery", {
		dates: {
			[iso(0)]: ["carbonara", { item: { name: "Leftover pizza", quantity: null } }],
			[iso(2)]: ["beef_stew_wine_olives"],
		},
	});
	const meals = page.getByRole("list", { name: "Meals", exact: true }).getByRole("listitem");
	await expect(meals).toHaveCount(0);
	await page.getByRole("button", { name: /^resolved from 2 meals/ }).click();
	await expect(meals).toHaveText([/today.*Spaghetti Carbonara.*to buy/, /Beef Stew.*14 to buy/]);
	await row(page, "Stewing beef").click();
	await expect(meals.last()).toContainText("13 to buy");

	// The meal's own sheet, over the list; its recipe, and back to the list.
	await meals.last().getByRole("button").click();
	const dialog = page.getByRole("dialog");
	await expect(dialog.getByRole("heading", { name: /^Beef Stew/ })).toBeVisible();
	await dialog.getByRole("link", { name: /^View recipe/ }).click();
	await expect(page.getByText(/^As planned for/)).toBeVisible();
	await page.getByRole("button", { name: "‹ Back" }).click();
	await expect(row(page, "Stewing beef")).toHaveAttribute("aria-pressed", "true");

	await page.getByRole("button", { name: "Today", exact: true }).click();
	await page.getByRole("button", { name: /^resolved from 1 meal/ }).click();
	await expect(meals).toHaveText([/Spaghetti Carbonara/]);
});

test("the grocery range limits the meals, and the tab shows what is left", async ({ page }) => {
	await open(page, "/grocery", {
		dates: { [iso(0)]: ["tiramisu"], [iso(5)]: ["beef_stew_wine_olives"] },
	});
	await expect(page.getByText("resolved from 2 meals")).toBeVisible();
	await expect(row(page, "Stewing beef")).toBeVisible();
	await page.getByRole("button", { name: "Today", exact: true }).click();
	await expect(page.getByText("resolved from 1 meal")).toBeVisible();
	await expect(row(page, "Stewing beef")).toHaveCount(0);
	const summary = await page.getByText(/^\d+ of \d+ left to buy · Today · 1 meal$/).textContent();
	const left = summary?.split(" ")[0];
	await expect(page.getByRole("link", { name: `Grocery ${left}` })).toBeVisible();
	await page.reload(); // the range is this device's, and remembered
	await expect(page.getByRole("button", { name: "Today", exact: true })).toHaveAttribute(
		"aria-pressed",
		"true",
	);
});

test("ticks survive looking at fewer days, and a reload meanwhile", async ({ page }) => {
	await open(page, "/grocery", {
		dates: { [iso(0)]: ["tiramisu"], [iso(5)]: ["beef_stew_wine_olives"] },
	});
	await row(page, "Stewing beef").click();
	await page.getByRole("button", { name: "Today", exact: true }).click();
	await expect(row(page, "Stewing beef")).toHaveCount(0);
	await page.reload();
	await page.getByRole("button", { name: "All planned" }).click();
	await expect(row(page, "Stewing beef")).toHaveAttribute("aria-pressed", "true");
});

test("5. a tick survives a reload, and drops when the plan needs more", async ({ page }) => {
	await open(page, "/grocery", { dates: { [iso(0)]: ["beef_stew_wine_olives"] } });
	await row(page, "Onion").click();
	await row(page, "Stewing beef").click();
	await expect(row(page, "Onion")).toHaveAttribute("aria-pressed", "true");
	// Ticked lines sink to the bottom of their aisle.
	await expect(
		page.getByRole("region", { name: "Produce" }).getByRole("listitem").last(),
	).toContainText("Onion");

	await page.reload();
	await expect(row(page, "Onion")).toHaveAttribute("aria-pressed", "true");
	await expect(row(page, "Stewing beef")).toHaveAttribute("aria-pressed", "true");

	// More onion is needed now; the beef is unchanged.
	await page.getByLabel("Add an extra").fill("onion 100 g");
	await page
		.getByRole("list", { name: "Suggestions" })
		.getByRole("button", { name: /^Onion/ })
		.click();
	await expect(row(page, "Onion")).toContainText("250 g");
	await expect(row(page, "Onion")).toHaveAttribute("aria-pressed", "false");
	await expect(row(page, "Stewing beef")).toHaveAttribute("aria-pressed", "true");
});

test("extras: a dictionary pick converts, anything else is kept as typed", async ({ page }) => {
	await open(page, "/grocery");
	await expect(page.getByText("0 to buy. Suspicious.")).toBeVisible();
	const field = page.getByLabel("Add an extra");

	await field.fill("milk 1 l");
	await page
		.getByRole("list", { name: "Suggestions" })
		.getByRole("button", { name: /^Milk/ })
		.click();
	await expect(row(page, "Milk")).toContainText("1 l");
	await expect(row(page, "Milk")).toContainText("extra");

	await field.fill("2 eggs");
	await page
		.getByRole("list", { name: "Suggestions" })
		.getByRole("button", { name: /^Egg Dairy/ })
		.click();
	await expect(row(page, "Egg")).toContainText("2");

	// Flour is sold by weight: "1 bag" can't be added up, so it stays as typed, on the flour line's name.
	await field.fill("flour 1 bag");
	await page
		.getByRole("list", { name: "Suggestions" })
		.getByRole("button", { name: /^Flour/ })
		.click();
	await expect(row(page, "Flour")).toContainText("1 bag");

	await field.fill("toilet paper 1 pack");
	await field.press("Enter");
	await expect(page.getByRole("region", { name: "Household" })).toContainText("Toilet paper");

	const extras = page.getByRole("list", { name: "Extras" });
	await expect(extras.getByRole("listitem")).toHaveText([
		/Milk.*1 l/,
		/Egg.*2/,
		/Flour.*1 bag/,
		/Toilet paper.*1 pack/,
	]);
	await extras.getByRole("button", { name: "Remove Milk" }).click();
	await expect(row(page, "Milk")).toHaveCount(0);
});

test("household things have their own aisle and one name, and are not a meal's ingredient", async ({
	page,
}) => {
	await open(page, "/grocery", { dates: { [iso(0)]: ["carbonara"] } });
	const field = page.getByLabel("Add an extra");
	await field.fill("loo roll 1");
	await field.press("Enter");
	await field.fill("toilet paper 1 pack");
	await field.press("Enter");
	const household = page.getByRole("region", { name: "Household" });
	await expect(household.getByRole("listitem")).toHaveCount(1);
	await expect(row(page, "Toilet paper")).toContainText("2 packs");
	await field.fill("dish soap");
	await field.press("Enter");
	await expect(row(page, "Dish soap")).not.toContainText("to taste");

	await page.getByRole("link", { name: "Plan", exact: true }).click();
	await page.getByRole("button", { name: "Spaghetti Carbonara", exact: true }).click();
	const dialog = page.getByRole("dialog");
	await dialog.getByRole("button", { name: "+ Add an ingredient" }).click();
	await dialog.getByLabel("Add an ingredient", { exact: true }).fill("toilet paper");
	await expect(dialog.getByRole("list", { name: "Suggestions" })).toHaveText(
		"Use “Toilet paper”as typed",
	);
});

test("the last plan comes back when the app is opened again", async ({ page }) => {
	await open(page, "/", { dates: { [iso(1)]: ["carbonara"] } });
	await expect(page.getByText(/^1 meal( ·|$)/)).toBeVisible();
	await page.goto("about:blank");
	await page.goto("/"); // as the home-screen icon does
	await expect(page.getByText(/^1 meal( ·|$)/)).toBeVisible();
});

test("an old plan link just opens the app, and leaves the plan alone", async ({ page }) => {
	await open(page, "/", { dates: { [iso(1)]: ["carbonara"] } });
	await expect(page.getByText(/^1 meal( ·|$)/)).toBeVisible();
	const old = Buffer.from(JSON.stringify({ dates: { [iso(1)]: ["lasagna", "tiramisu"] } }));
	await page.goto("about:blank");
	await page.goto(`/#/?plan=${old.toString("base64url")}`);
	await expect(page.getByText(/^1 meal( ·|$)/)).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Spaghetti Carbonara", exact: true }),
	).toBeVisible();
});

test("the grocery list is copied as text", async ({ page, context }) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await open(page, "/grocery", {
		dates: { [iso(0)]: ["fennel_orange_salad"] },
		extras: [{ name: "Candles", quantity: null }],
	});
	await page.getByRole("button", { name: "Copy list" }).click();
	await expect(page.getByTestId("toast")).toHaveText("List copied");
	const text = await page.evaluate(() => navigator.clipboard.readText());
	expect(text).toMatch(/^Produce\n- Fennel: \d/);
	expect(text).toContain("\n\nOther\n- Candles");
});

test("a recipe's illustration travels between its card and its page", async ({ page }) => {
	await open(page, "/recipes");
	// Count the view transitions the router starts.
	await page.evaluate(() => {
		const w = window as unknown as { transitions: number };
		w.transitions = 0;
		const start = document.startViewTransition.bind(document);
		document.startViewTransition = ((...args: Parameters<typeof start>) => {
			w.transitions++;
			return start(...args);
		}) as typeof document.startViewTransition;
	});
	const count = () =>
		page.evaluate(() => (window as unknown as { transitions: number }).transitions);
	const name = (locator: ReturnType<typeof page.locator>) =>
		locator.evaluate((el) => getComputedStyle(el).viewTransitionName);

	const card = page.getByRole("link", { name: /Spaghetti Carbonara/ });
	expect(await name(card.locator("img"))).toBe("recipe-carbonara");
	await card.click();
	await expect(page.getByRole("heading", { name: "Spaghetti Carbonara" })).toBeVisible();
	expect(await name(page.locator("article img"))).toBe("recipe-carbonara");
	expect(await count()).toBe(1);

	await page.getByRole("button", { name: "‹ Back" }).click();
	await expect(page.getByText("39 of 39")).toBeVisible();
	expect(await count()).toBe(2);

	// Changing the plan or the filters rewrites the address without a transition.
	await page.getByLabel("Search recipes").fill("carbonara");
	await expect(page.getByText("1 of 39")).toBeVisible();
	expect(await count()).toBe(2);
});

test("everything bought gets a stamp", async ({ page }) => {
	const item = { name: "Matches", quantity: null };
	await open(page, "/grocery", {
		dates: { [iso(1)]: [{ item, buy: true }] },
		extras: [{ name: "milk", amount: 1, unit: "l" }],
	});
	await expect(page.getByText("ALL BOUGHT")).toHaveCount(0);
	await row(page, "Matches").click(); // on a day of the plan: it stays, struck through
	await expect(page.getByText("1 / 2")).toBeVisible();
	await row(page, "Milk").click(); // on no day: it leaves
	await expect(row(page, "Milk")).toHaveCount(0);
	await expect(page.getByText("ALL BOUGHT")).toBeVisible();
	await expect(page.getByRole("link", { name: "Grocery", exact: true })).toBeVisible(); // no badge left
	await row(page, "Matches").click();
	await expect(page.getByText("ALL BOUGHT")).toHaveCount(0);
});

test("bought and have it: an extra leaves with an undo, a recipe's ingredient stays", async ({
	page,
}) => {
	// 1 onion (150 g) for the stew, and 100 g more.
	await open(page, "/grocery", {
		dates: { [iso(0)]: ["beef_stew_wine_olives"] },
		extras: [
			{ name: "onion", amount: 100, unit: "g" },
			{ name: "dish_soap", amount: 1 },
		],
	});
	const extras = page.getByRole("list", { name: "Extras" }).getByRole("listitem");
	const toast = page.getByTestId("toast");
	const haveIt = (name: string) =>
		page.getByRole("button", { name: `Have it: ${name}`, exact: true });

	await row(page, "Dish soap").click();
	await expect(row(page, "Dish soap")).toHaveCount(0);
	await expect(extras).toHaveCount(1);
	await expect(toast).toContainText("Dish soap: bought");
	await toast.getByRole("button", { name: "Undo" }).click();
	await expect(row(page, "Dish soap")).toContainText("1 bottle");
	await expect(extras).toHaveCount(2);
	await expect(toast).toBeEmpty();

	await haveIt("Onion").click();
	await expect(toast).toContainText("Onion: have it");
	await expect(row(page, "Onion")).toHaveAttribute("aria-pressed", "true");
	await expect(row(page, "Onion")).toContainText("150 g");
	await expect(haveIt("Onion")).toHaveCount(0);
	await expect(extras).toHaveCount(1);

	// Only for the recipe: nothing left the list, so tapping it again is the undo.
	await row(page, "Stewing beef").click();
	await expect(row(page, "Stewing beef")).toHaveAttribute("aria-pressed", "true");
	await expect(toast).toContainText("Onion");
	await page.reload();
	await expect(row(page, "Stewing beef")).toHaveAttribute("aria-pressed", "true");
	await row(page, "Stewing beef").click();
	await expect(row(page, "Stewing beef")).toHaveAttribute("aria-pressed", "false");
});

test("when the last extra is bought the list is done, not suspicious", async ({ page }) => {
	await open(page, "/grocery", { extras: [{ name: "Matches", quantity: null }] });
	await row(page, "Matches").click();
	await expect(page.getByText("0 to buy. All done.")).toBeVisible();
	await page.getByRole("button", { name: "Undo" }).click();
	await expect(row(page, "Matches")).toBeVisible();
});

test.describe("with reduced motion", () => {
	test.use({ reducedMotion: "reduce" });

	test("the app works the same", async ({ page }) => {
		await open(page, "/grocery", { dates: { [iso(0)]: ["beef_stew_wine_olives"] } });
		await row(page, "Onion").click();
		await expect(row(page, "Onion")).toHaveAttribute("aria-pressed", "true");
		// A moment later, what still animates is a fade: nothing moves, scales or rotates.
		await page.waitForTimeout(60);
		const moving = await page.evaluate(() =>
			document
				.getAnimations()
				.flatMap((a) => (a.effect as KeyframeEffect).getKeyframes().flatMap((k) => Object.keys(k)))
				.filter((property) => ["transform", "translate", "scale", "rotate"].includes(property)),
		);
		expect(moving).toEqual([]);
		await page.getByRole("link", { name: "Recipes" }).click();
		await page.getByRole("link", { name: /Beef Stew with Wine and Olives/ }).click();
		await page.getByRole("button", { name: "More servings" }).click();
		await expect(page.getByRole("list", { name: "Ingredients" })).toContainText("2.5 cloves");
		await page.getByRole("button", { name: /Stir in the tomato paste/ }).click();
		await page.getByRole("button", { name: "‹ Back" }).click();
		await expect(page.getByText("39 of 39")).toBeVisible();
	});
});
