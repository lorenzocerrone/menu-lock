import { expect, test } from "@playwright/test";
import { iso, open, row } from "./helpers";

// The store is the plan: going back or forward never brings back an older one.

test("Back after adding a meal keeps it", async ({ page }) => {
	await open(page, "/planner", { dates: { [iso(1)]: ["carbonara"] } });
	await page.getByRole("link", { name: "Recipes" }).click();
	await page.getByRole("link", { name: /Saffron Risotto/ }).click();
	await page.getByRole("button", { name: "Add to week" }).click();
	await page.getByRole("button", { name: /^Tomorrow/ }).click();
	await expect(page.getByTestId("toast")).toHaveText("Added to tomorrow");
	await page.getByRole("button", { name: "‹ Back" }).click(); // to the recipes
	await page.goBack(); // to the plan, as it was before the risotto
	await expect(page.getByRole("heading", { name: "Plan" })).toBeVisible();
	await expect(page.getByText("2 meals · 14 days")).toBeVisible();
	await page.goForward();
	await page.getByRole("link", { name: "Plan" }).click();
	await expect(page.getByText("2 meals · 14 days")).toBeVisible();
	await page.reload();
	await expect(page.getByText("2 meals · 14 days")).toBeVisible();
});

test("Back after changing a meal's ingredient keeps the change on the grocery list", async ({
	page,
}) => {
	await open(page, "/planner", { dates: { [iso(0)]: ["beef_stew_wine_olives"] } });
	await page.getByRole("link", { name: /^Grocery/ }).click();
	await expect(row(page, "Salt")).toBeVisible();
	await page.getByRole("link", { name: "Plan" }).click();

	const dialog = page.getByRole("dialog");
	const lines = dialog.getByRole("list", { name: "Ingredients of this meal" });
	await page
		.getByRole("region")
		.first()
		.getByRole("button", { name: /^Beef Stew/ })
		.click();
	await lines.getByRole("button", { name: /^Salt/ }).click();
	await dialog.getByRole("button", { name: "Leave out" }).click();
	await dialog.getByRole("button", { name: "Close" }).click();

	await page.goBack(); // the phone's back gesture, to the grocery page from before
	await expect(page.getByRole("heading", { name: "Grocery" })).toBeVisible();
	await expect(row(page, "Onion")).toBeVisible();
	await expect(row(page, "Salt")).toHaveCount(0);
});

test("a date far in the future can't hang the planner", async ({ page }) => {
	await open(page, "/planner", { dates: { "9999-12-31": ["carbonara"], [iso(1)]: ["lasagna"] } });
	await expect(page.getByText("1 meal · 14 days")).toBeVisible();
	await expect(page.getByRole("button", { name: "Lasagna", exact: true })).toBeVisible();
});

test("Back after a reload keeps a meal added before it", async ({ page }) => {
	await open(page, "/planner", { dates: { [iso(0)]: ["carbonara"] } });
	await expect(page.getByText("1 meal · 14 days")).toBeVisible();
	await page.getByRole("link", { name: "Recipes" }).click();
	await page.getByRole("link", { name: /Tiramis/ }).click();
	await page.getByRole("button", { name: /Add to week/ }).click();
	await page
		.getByRole("dialog")
		.getByRole("button", { name: /Tomorrow/ })
		.click();
	await expect(page.getByTestId("toast")).toContainText("Added to tomorrow");
	const plan = () => page.evaluate(() => localStorage.getItem("menu-lock.state"));
	await expect.poll(plan).toContain("tiramisu");

	await page.reload(); // as an app update does
	await expect(page.getByRole("heading", { name: /Tiramis/ })).toBeVisible();
	await page.goBack(); // the recipes
	await expect(page.getByRole("heading", { name: "Recipes" })).toBeVisible();
	await page.getByRole("link", { name: "Plan" }).click();
	await expect(page.getByText("2 meals · 14 days")).toBeVisible();
});

test("ticks on a list of extras alone survive a reload", async ({ page }) => {
	await open(page, "/grocery", {
		dates: { [iso(0)]: [{ item: { name: "milk", amount: 1, unit: "l" }, buy: true }] },
		extras: [{ name: "Bin bags", quantity: null }],
	});
	await row(page, "Milk").click();
	await expect(row(page, "Milk")).toHaveAttribute("aria-pressed", "true");
	await page.reload();
	await expect(row(page, "Milk")).toHaveAttribute("aria-pressed", "true");
});

test("a planned meal's recipe page survives a reload, and the meal being moved", async ({
	page,
}) => {
	await open(page, "/planner", {
		dates: { [iso(0)]: ["carbonara", { recipe: "carbonara", servings: 7 }] },
	});
	await page.getByRole("button", { name: "Spaghetti Carbonara serves 7" }).click();
	await page.getByRole("button", { name: "Move up" }).click();
	await page.getByRole("link", { name: "View recipe and steps" }).click();
	const servings = page.getByRole("group", { name: "Servings" });
	await expect(servings).toContainText("7");
	await page.reload();
	await expect(servings).toContainText("7");
});
