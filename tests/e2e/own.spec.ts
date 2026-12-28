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
			{ id: "tacos-k3f9", version: 1, hidden: false, recipe },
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
	await page.goto("/#/recipes");
	await expect(page.getByText("39 of 39")).toBeVisible(); // one more, one hidden
	await expect(page.getByRole("heading", { name: "Affogato" })).toHaveCount(0);
});
