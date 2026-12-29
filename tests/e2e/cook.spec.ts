import { expect, test } from "@playwright/test";
import { iso, open } from "./helpers";

// Cooking mode (docs/ROADMAP.md, step K), on a device by itself.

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
	await expect(page.getByText("Step 1 of 5")).toBeVisible();
	await expect(ingredients.getByRole("listitem")).toHaveCount(1);
	await page.getByRole("button", { name: "See all steps" }).click();
	await page.getByRole("button", { name: /Roast\.$/ }).click();
	await expect(page.getByText("Step 3 of 5")).toBeVisible();
	await page.reload();
	await expect(page.getByText("Step 3 of 5")).toBeVisible();

	for (const _ of [4, 5]) await page.getByRole("button", { name: "Next", exact: true }).click();
	await page.getByRole("button", { name: "Done", exact: true }).click();
	await expect(page).toHaveURL(/#\/$/);
	await expect(page.getByRole("link", { name: /Roast Potatoes.* step 5/ })).toHaveCount(0);
	await page.getByRole("button", { name: "Undo" }).click();
	await expect(page.getByRole("link", { name: /Roast Potatoes.* step 5/ })).toBeVisible();
});

test("a timer is changed before and while it runs, and says so everywhere when it is done", async ({
	page,
}) => {
	await page.clock.install();
	await open(page, "/recipe/roast_potatoes_rosemary");
	await page.getByRole("button", { name: "Cook", exact: true }).click();
	await page.getByRole("button", { name: "See all steps" }).click();
	await page.getByRole("button", { name: /Roast\.$/ }).click();

	await page.getByRole("button", { name: "One minute less" }).click();
	await page.getByRole("button", { name: "Start 19:00" }).click();
	const timer = page.getByRole("list", { name: /^Timers/ }).getByRole("listitem");
	await page.getByRole("button", { name: "Potatoes: one minute more" }).click();
	await page.clock.runFor(60_000);
	await expect(timer.getByRole("timer")).toHaveText(/^(19:00|18:5\d)$/);

	await page.getByRole("button", { name: "‹ Close" }).click();
	const strip = page.getByRole("link", { name: /step 3/ });
	await expect(strip).toContainText(/Potatoes 1\d:\d\d left/);
	await page.clock.runFor(20 * 60_000);
	await expect(strip).toContainText("Potatoes is done");
	await strip.click();
	await expect(timer).toContainText("Potatoes is done");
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
	await expect(page.getByText(/^Step 1 of/)).toBeVisible();
	await page.getByRole("button", { name: "See all steps" }).click();
	await page.getByRole("button", { name: "Stop cooking" }).click();
	await expect(page.getByRole("link", { name: /^Spaghetti Carbonara ·/ })).toHaveCount(0);
});

test("a step's timer waits for the steps it needs, and for no others", async ({ page }) => {
	await open(page, "/recipe/lasagna");
	await page.getByRole("button", { name: "Cook", exact: true }).click();
	const go = async (text: RegExp) => {
		await page.getByRole("button", { name: "See all steps" }).click();
		await page.getByRole("button", { name: text }).click();
	};
	await go(/Add the passata/);
	await page.getByRole("button", { name: "Start 1:30:00" }).click();
	await go(/Warm the milk/); // the béchamel can overlap the ragù
	await page.getByRole("button", { name: "Start 5:00" }).click();
	await go(/melt the butter/);
	await expect(page.getByText("Waits for: Warm the milk", { exact: true })).toBeVisible();
	await expect(page.getByRole("button", { name: /^Start/ })).toHaveCount(0);
	await go(/^10 ?Layer/);
	await expect(page.getByText("Waits for: Ragù, Warm the milk")).toBeVisible();
	await go(/melt the butter/);
	await page.getByRole("button", { name: "Warm the milk: stop the timer" }).click();
	await expect(page.getByRole("button", { name: "Start 3:00" })).toBeVisible();
});
