import { expect, test } from "@playwright/test";

// The service worker would hide the page's requests from page.route.
test.use({ serviceWorkers: "block" });

test("an expired login shows a way to sign in again, and only then", async ({ page }) => {
	let status = 200;
	await page.route("**/sw.js", (route) => route.fulfill({ status }));
	const link = page.getByRole("link", { name: "Sign in again" });

	const first = page.waitForResponse("**/sw.js");
	await page.goto("/");
	await first;
	await expect(page.getByRole("heading", { name: "Recipes" })).toBeVisible();
	await expect(link).toHaveCount(0);

	status = 401;
	await page.reload();
	await expect(link).toHaveAttribute("href", "/signin");

	status = 200;
	await page.evaluate(() => window.dispatchEvent(new Event("online")));
	await expect(link).toHaveCount(0);
});
