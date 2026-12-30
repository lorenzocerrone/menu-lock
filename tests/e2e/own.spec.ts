import { expect, test } from "@playwright/test";
import { iso, open, row } from "./helpers";

test("the household's own recipes work without a connection, and one that can't be read harms nothing", async ({
	page,
}) => {
	const recipe = {
		id: "tacos-k3f9",
		title: "Seitan Tacos",
		author: "Ada",
		servings: 2,
		ingredients: [{ ingredient: "seitan-x1y2", amount: 300, unit: "g" }],
		steps: ["Fold."],
	};
	const own = {
		rev: "1.4.40",
		recipes: [
			{ id: "tacos-k3f9", version: 1, hidden: false, recipe, date: "2020-01-06", by: "Zoe" },
			{ id: "carbonara", version: 1, hidden: false, recipe: { title: 7 } },
			{ id: "affogato", version: 1, hidden: true, recipe: null },
		],
		ingredients: { "seitan-x1y2": { name: "Seitan", unit: "g", aisle: "Pantry" } },
	};
	await page.addInitScript((own) => {
		try {
			localStorage.setItem("menu-lock.recipes", own);
		} catch {
			// about:blank has no storage
		}
	}, JSON.stringify(own));
	await open(page, "/", { dates: { [iso()]: ["tacos-k3f9", "carbonara", "affogato"] } });
	for (const title of ["Seitan Tacos", "Spaghetti Carbonara", "Affogato"])
		await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();

	await page.goto("/#/grocery");
	await expect(row(page, "Seitan")).toContainText("300 g");
	await page.goto("/#/recipe/tacos-k3f9");
	await expect(page.getByRole("heading", { name: "Seitan Tacos" })).toBeVisible();
	await page.getByRole("button", { name: /^Your recipe added by Zoe · Mon 6 Jan 2020/ }).click();
	await expect(page.getByRole("dialog")).toContainText("isn’t kept on this phone");
	await page.keyboard.press("Escape");
	const add = page.getByRole("button", { name: "Add to week" });
	await expect(add).toBeVisible();
	// A hidden recipe can still be read, from the meal it is planned for, but not planned again.
	await page.goto("/#/recipe/affogato");
	await expect(page.getByRole("button", { name: /^Deleted from your recipes/ })).toBeVisible();
	await expect(add).toHaveCount(0);
	await page.goto("/#/recipe/carbonara");
	await expect(page.getByText("your version can’t be read")).toBeVisible();
	await page.goto("/#/recipe/hummus");
	await expect(add).toBeVisible();
	await expect(page.getByText("See the changes")).toHaveCount(0);
	await page.goto("/#/recipes");
	await expect(page.getByText("39 of 39")).toBeVisible(); // one more, one hidden
	await expect(page.getByRole("heading", { name: "Affogato" })).toHaveCount(0);
	// Without a connection a deleted recipe can be seen, but not brought back.
	await page.getByRole("link", { name: "Household", exact: true }).click();
	// Nothing can be erased without one either.
	await page.getByRole("button", { name: "Reset…" }).click();
	const sheet = page.getByRole("dialog");
	await expect(sheet).toContainText("Your own recipes1");
	await expect(sheet).toContainText("This needs a connection");
	await sheet.getByLabel("Type RESET to go on").fill("RESET");
	await expect(sheet.getByRole("button", { name: "Reset", exact: true })).toBeDisabled();
	await sheet.getByRole("button", { name: "Keep everything" }).click();
	await page.getByRole("link", { name: "Deleted recipes 1 ›" }).click();
	await page.getByRole("button", { name: "Bring back Affogato" }).click();
	await expect(page.getByTestId("toast")).toHaveText("Not saved: no connection");
});
