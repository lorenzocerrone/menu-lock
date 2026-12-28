import { expect, test } from "@playwright/test";
import { iso, open } from "./helpers";

test("the three tabs navigate with hash routes", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByRole("heading", { name: "menu.lock" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "Plan" })).toBeVisible(); // what the app opens on
	await expect(page.getByRole("link", { name: "Plan", exact: true })).toHaveAttribute(
		"aria-current",
		"page",
	);

	await page.getByRole("link", { name: "Recipes" }).click();
	await expect(page).toHaveURL(/#\/recipes$/);
	await expect(page.getByRole("heading", { name: "Recipes" })).toBeVisible();
	// The bundled data loaded and passed validation in the browser.
	await expect(page.getByText("39 of 39")).toBeVisible();

	await page.getByRole("link", { name: "Plan", exact: true }).click();
	await expect(page).toHaveURL(/#\/$/);
	await expect(page.getByRole("heading", { name: "Plan" })).toBeVisible();

	await page.getByRole("link", { name: "Grocery" }).click();
	await expect(page).toHaveURL(/#\/grocery$/);
	await expect(page.getByRole("link", { name: "Grocery" })).toHaveAttribute("aria-current", "page");
});

test("a deep link survives a reload", async ({ page }) => {
	await page.goto("/#/grocery");
	await page.reload();
	await expect(page.getByRole("heading", { name: "Grocery" })).toBeVisible();
});

test("a sheet takes the keyboard focus, keeps it, and gives it back", async ({ page }, info) => {
	test.skip(info.project.name !== "desktop", "keyboard");
	await open(page, "/");
	const trigger = page.getByRole("button", { name: /^Add a meal on / }).first();
	await trigger.focus();
	await page.keyboard.press("Enter");
	const dialog = page.getByRole("dialog");
	await expect(dialog).toBeVisible();
	for (let i = 0; i < 25; i++) {
		await page.keyboard.press("Tab");
		const inside = await dialog.evaluate((el) => el.contains(document.activeElement));
		expect(inside, `Tab ${i + 1} stays in the sheet`).toBe(true);
	}
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(trigger).toBeFocused();
});

test("an address that is no page has the tabs and a way back, keeping the plan", async ({
	page,
}) => {
	await open(page, "/shopping", { dates: { [iso(1)]: ["carbonara"] } });
	await expect(page.getByRole("heading", { name: "No such page" })).toBeVisible();
	await page.getByRole("link", { name: "‹ The plan" }).click();
	await expect(page.getByText(/^1 meal( ·|$)/)).toBeVisible();
});
