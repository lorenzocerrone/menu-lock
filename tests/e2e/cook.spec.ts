import { expect, test } from "@playwright/test";
import { iso, open } from "./helpers";

// Cooking mode (docs/ROADMAP.md, step K), on a device by itself.

const PHONE = { width: 390, height: 844 };

const plan = {
	dates: {
		[iso(0)]: [
			{
				recipe: "roast_potatoes_rosemary",
				servings: 2,
				changes: [{ skip: "garlic" }],
			},
		],
	},
};

test("a planned meal is cooked step by step, and survives a reload", async ({ page }) => {
	await page.setViewportSize(PHONE);
	await open(page, "/", plan);
	await page
		.getByRole("button", { name: /^Roast Potatoes with Rosemary/ })
		.first()
		.click();
	await page.getByRole("link", { name: /View recipe and steps/ }).click();
	await page.getByRole("button", { name: "Cook", exact: true }).click();

	await expect(page.getByRole("heading", { name: "Get out" })).toBeVisible();
	await expect(page.getByText("Have ready: oven 200 °C, baking tray")).toBeVisible();
	const ingredients = page.getByRole("list", { name: "Ingredients" });
	await expect(ingredients).toContainText("0.5 kg"); // for 2 of 4
	await expect(ingredients.getByRole("listitem").filter({ hasText: "Garlic" })).toContainText(
		"left out",
	);

	await page.getByRole("button", { name: "Start cooking" }).click();
	const now = page.getByRole("list", { name: "Now" }).getByRole("listitem");
	const done = page.getByRole("button", { name: /: done$/ });
	await expect(now.getByText(/^Step 1 ·/)).toBeVisible();
	await done.click();
	await done.click();
	await expect(now.getByText(/^Step 3 ·/)).toBeVisible();
	await page.reload();
	await expect(now.getByText(/^Step 3 ·/)).toBeVisible();
	// One was too quick: it, and what came after, are to be done again.
	await page.getByRole("button", { name: /^Cut the potatoes/ }).click();
	await page.getByRole("button", { name: /: not done yet$/ }).click();
	await page.getByRole("button", { name: "‹ All steps" }).click();
	await expect(now.getByText(/^Step 1 ·/)).toBeVisible();

	for (const n of [1, 2, 3, 4, 5]) {
		await expect(now.getByText(new RegExp(`^Step ${n} ·`))).toBeVisible();
		await done.click();
	}
	await expect(page).toHaveURL(/#\/$/);
	const strip = page.getByRole("link", { name: /Roast Potatoes.* 4 of 5 done/ });
	await expect(strip).toHaveCount(0);
	await page.getByRole("button", { name: "Undo" }).click();
	await expect(strip).toBeVisible();
});

test("a timer is changed before and while it runs, and says so everywhere when it is done", async ({
	page,
}) => {
	await page.clock.install();
	await open(page, "/recipe/roast_potatoes_rosemary");
	await page.getByRole("button", { name: "Cook", exact: true }).click();
	await page.getByRole("button", { name: "Start cooking" }).click();
	await page.getByRole("button", { name: /: done$/ }).click();
	await page.getByRole("button", { name: /: done$/ }).click();

	await page.getByRole("button", { name: "Potatoes: one minute less" }).click();
	await page.getByRole("button", { name: "Start 19:00" }).click();
	const timer = page.getByRole("timer");
	await page.getByRole("button", { name: "Potatoes: one minute more" }).click();
	await page.clock.runFor(60_000);
	await expect(timer).toHaveText(/^(19:00|18:5\d)$/);

	await page.getByRole("button", { name: "‹ Close" }).click();
	const strip = page.getByRole("link", { name: /2 of 5 done/ });
	await expect(strip).toContainText(/Potatoes 1\d:\d\d left/);
	await page.clock.runFor(20 * 60_000);
	await expect(strip).toContainText("Potatoes is done");
	await strip.click();
	await expect(page.getByRole("timer", { name: "Potatoes is done" })).toBeVisible();
	await page.getByRole("button", { name: "Potatoes: stop the timer" }).click();
	await expect(timer).toHaveCount(0);
});

test("another dish is only started after asking, and the sound can be switched off", async ({
	page,
}) => {
	await open(page, "/recipe/lasagna");
	await page.getByRole("button", { name: "Cook", exact: true }).click();
	await page.getByRole("button", { name: "Sound on" }).click();
	await page.reload();
	await expect(page.getByRole("button", { name: "Sound off" })).toBeVisible();

	await open(page, "/recipe/carbonara");
	await page.getByRole("button", { name: "Cook", exact: true }).click();
	await expect(page.getByText(/^Lasagna is being cooked/)).toBeVisible();
	await page.getByRole("button", { name: "Keep cooking" }).click();
	await expect(page.getByRole("link", { name: /^Lasagna/ })).toBeVisible();
	await page.getByRole("button", { name: "Cook", exact: true }).click();
	await page.getByRole("button", { name: "Cook this" }).click();
	await expect(page.getByRole("heading", { name: "Spaghetti Carbonara" })).toBeVisible();
	await page.getByRole("button", { name: "Start cooking" }).click();
	await expect(page.getByText(/^Step 1( |$)/)).toBeVisible();
	await page.getByRole("button", { name: "Stop cooking" }).click();
	await expect(page.getByRole("link", { name: /^Spaghetti Carbonara ·/ })).toHaveCount(0);
});

test("only the steps that others don't hold up can be done, on a phone", async ({ page }) => {
	await page.setViewportSize(PHONE);
	await open(page, "/recipe/lasagna");
	await page.getByRole("button", { name: "Cook", exact: true }).click();
	await page.getByRole("button", { name: "Start cooking" }).click();
	const now = page.getByRole("list", { name: "Now" }).getByRole("listitem");
	const mine = page.getByRole("button", { name: / done$/ });
	await expect(mine).toHaveCount(3); // the vegetables, the milk and the parmesan
	await expect(page.getByRole("img", { name: "0 of 12 done" })).toBeVisible();
	await page.getByRole("button", { name: "Warm the milk: Start 5:00" }).click();
	await page.getByRole("button", { name: /^Whisk in the warm milk/ }).click();
	await expect(page.getByText(/^Waits for: /)).toBeVisible();
	await expect(page.getByRole("button", { name: /Start/ })).toHaveCount(0);
	await page.getByRole("button", { name: "‹ All steps" }).click();
	await page.getByRole("button", { name: "Warm the milk: done" }).click();
	await expect(page.getByRole("timer")).toHaveCount(0);
	await expect(now.filter({ hasText: "Melt the butter" })).toBeVisible();
	await page.getByRole("button", { name: "Stop cooking" }).click();
	await expect(page).toHaveURL(/#\/$/);
	await page.getByRole("button", { name: "Undo" }).click();
	await expect(page.getByRole("link", { name: /^Lasagna · 1 of 12 done/ })).toBeVisible();
});

test("on a wide screen the tree is a map beside one step", async ({ page }) => {
	await page.setViewportSize({ width: 1180, height: 820 });
	await open(page, "/recipe/lasagna");
	await page.getByRole("button", { name: "Cook", exact: true }).click();
	await page.getByRole("button", { name: "Start cooking" }).click();
	const map = page.getByRole("navigation", { name: "All steps" });
	const step = page.getByRole("article");
	await expect(map.getByRole("button")).toHaveCount(12);
	await expect(step).toContainText("Step 1 of 12 · Ragù");
	await map.getByRole("button", { name: /^Layer/ }).click();
	await expect(step).toContainText("Waits for: ");
	await map.getByRole("button", { name: /^Grate the parmesan/ }).click();
	await step.getByRole("button", { name: "Grate the parmesan: Start 3:00" }).click();
	await expect(step.getByRole("timer")).toBeVisible(); // it stays the one shown
	await step.getByRole("button", { name: "Grate the parmesan: done" }).click();
	await expect(map.getByRole("button", { name: /^Grate the parmesan ✓/ })).toBeVisible();
	await expect(step).toContainText("Step 1 of 12 · Ragù");
});
