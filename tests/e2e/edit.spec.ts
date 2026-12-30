import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test("the ingredients of a recipe are changed in its form", async ({ page }) => {
	await open(page, "/recipe/carbonara");
	await page.getByRole("link", { name: "Edit", exact: true }).click();
	const status = page.getByRole("article").getByRole("status");
	const save = page.getByRole("button", { name: "Save for everyone" });
	const sheet = page.getByRole("dialog");
	const ingredients = page.getByRole("list", { name: "Ingredients" });
	await expect(status).toHaveText("Nothing changed yet");
	await expect(save).toBeDisabled();

	// Something that can't be right is said, on the page and beside the field.
	await page.getByLabel("Title").fill("");
	await expect(status).toHaveText("The recipe needs a title");
	await page.getByLabel("Title").fill("Our Carbonara");
	await ingredients.getByRole("button", { name: /^Guanciale/ }).click();
	await sheet.getByLabel("How much, for 4").fill("a lot");
	await expect(sheet).toContainText("A number, or nothing");
	await sheet.getByLabel("How much, for 4").fill("200");
	await sheet.getByRole("button", { name: "Done" }).click();
	await expect(ingredients.getByRole("button", { name: /^Guanciale/ })).toContainText("200 g");

	// Another ingredient goes into the steps in its place.
	await ingredients.getByRole("button", { name: /^Guanciale/ }).click();
	await sheet.getByRole("button", { name: /^Use something else/ }).click();
	await sheet.getByLabel("Use instead").fill("speck");
	await sheet.getByRole("button", { name: /^Speck/ }).click();
	await expect(sheet.getByRole("heading", { name: "Speck" })).toBeVisible();
	await sheet.getByRole("button", { name: "Done" }).click();
	const steps = page.getByRole("list", { name: "Steps" });
	await expect(steps).toContainText("Speck");
	await expect(steps).not.toContainText("· Guanciale");

	// A new ingredient goes straight to its amount; one that doesn't exist is said.
	await page.getByRole("button", { name: "+ Ingredient" }).click();
	await sheet.getByLabel("Add an ingredient").fill("xyzzy");
	await expect(sheet).toContainText("Not in the ingredient list");
	await sheet.getByLabel("Add an ingredient").fill("garlic");
	await sheet
		.getByRole("button", { name: /^Garlic/ })
		.first()
		.click();
	await sheet.getByLabel("How much, for 4").fill("1");
	await sheet.getByLabel("Unit").selectOption("other");
	await sheet.getByLabel("Unit").fill("head");
	await sheet.getByRole("button", { name: "Done" }).click();
	await expect(ingredients.getByRole("listitem").last()).toContainText("1 head");
});

test("the steps and tags too, and what was typed is kept until it can be saved", async ({
	page,
}) => {
	await open(page, "/recipe/carbonara");
	await page.getByRole("link", { name: "Edit", exact: true }).click();
	const status = page.getByRole("article").getByRole("status");
	const save = page.getByRole("button", { name: "Save for everyone" });
	const sheet = page.getByRole("dialog");
	const steps = page.getByRole("list", { name: "Steps" });
	await page.getByLabel("Title").fill("Our Carbonara");

	// A step that is added and left empty isn't there; one with text is, and can be moved.
	const count = await steps.getByRole("listitem").count();
	await page.getByRole("button", { name: "+ Step" }).click();
	await sheet.getByRole("button", { name: "Done" }).click();
	await expect(steps.getByRole("listitem")).toHaveCount(count);
	await page.getByRole("button", { name: "+ Step" }).click();
	await sheet.getByLabel("What to do").fill("Open the wine.");
	await sheet.getByLabel("Minutes").fill("5");
	await sheet.getByLabel("At most").fill("3");
	await expect(sheet).toContainText("“at most” is more than the minutes");
	await sheet.getByLabel("At most").fill("");
	await sheet.getByRole("button", { name: "Salt" }).click();
	await sheet.getByRole("button", { name: "Done" }).click();
	await page.getByRole("button", { name: "Reorder" }).last().click();
	await page.getByRole("button", { name: `Move step ${count + 1} up` }).click();
	await expect(steps.getByRole("listitem").nth(count - 1)).toContainText(
		"Open the wine.5 min · Salt",
	);

	await page.getByRole("button", { name: "+ Tag" }).click();
	await page.getByLabel("New tag").fill("Sunday");
	await page.getByLabel("New tag").press("Enter");
	await expect(page.getByRole("button", { name: "Remove tag sunday" })).toBeVisible();

	// There is no server here: it can't be saved, and nothing is lost.
	await expect(status).toContainText("Saving needs a connection");
	await expect(save).toBeDisabled();
	await page.reload();
	await expect(page.getByText("With what you typed before")).toBeVisible();
	await expect(page.getByLabel("Title")).toHaveValue("Our Carbonara");
	await expect(steps).toContainText("Open the wine.");

	await page.getByRole("button", { name: "Cancel" }).click();
	await sheet.getByRole("button", { name: "Keep editing" }).click();
	await expect(page.getByLabel("Title")).toHaveValue("Our Carbonara");
	await page.getByRole("button", { name: "Cancel" }).click();
	await sheet.getByRole("button", { name: "Throw away" }).click();
	await expect(page.getByRole("heading", { name: "Spaghetti Carbonara" })).toBeVisible();
	await page.getByRole("link", { name: "Edit", exact: true }).click();
	await expect(page.getByLabel("Title")).toHaveValue("Spaghetti Carbonara");
});
