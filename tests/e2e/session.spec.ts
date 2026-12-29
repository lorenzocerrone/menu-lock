import { expect, test } from "@playwright/test";
import { iso, open } from "./helpers";

// The service worker would hide the page's requests from page.route.
test.use({ serviceWorkers: "block" });

test("an expired login shows a way to sign in again, and only then", async ({ page }) => {
	let status = 200;
	await page.route("**/api/me", (route) => route.fulfill({ status }));
	const link = page.getByRole("link", { name: "Sign in again" });

	const first = page.waitForResponse("**/api/me");
	await page.goto("/");
	await first;
	await expect(page.getByRole("heading", { name: "Plan" })).toBeVisible();
	await expect(link).toHaveCount(0);

	status = 401;
	await page.reload();
	await expect(link).toHaveAttribute("href", "/signin");

	status = 200;
	await page.evaluate(() => window.dispatchEvent(new Event("online")));
	await expect(link).toHaveCount(0);
});

test("someone who isn't on the list is told so, keeps what they have, and is let in later", async ({
	page,
}) => {
	const refused = "You are signed in as eve@example.com, but that address is not on the list.";
	let status = 403;
	await page.route("**/api/me", (route) => route.fulfill({ status, json: { refused } }));
	await open(page, "/", { dates: { [iso(0)]: ["carbonara"] } });
	const notice = page.getByRole("alert");
	await expect(notice).toContainText(refused);
	await expect(notice.getByRole("link")).toHaveAttribute("href", "/cdn-cgi/access/logout");
	await expect(
		page.getByRole("button", { name: "Spaghetti Carbonara", exact: true }),
	).toBeVisible();

	status = 200;
	await page.evaluate(() => window.dispatchEvent(new Event("online")));
	await expect(notice).toHaveCount(0);
});

test("everyone is told when the server can't read the plan, and keeps what they have", async ({
	page,
}) => {
	const stopped = "The shared plan can't be read right now.";
	let json: object = { id: "ada", name: "Ada", stopped };
	await page.route("**/api/me", (route) => route.fulfill({ json }));
	await open(page, "/", { dates: { [iso(0)]: ["carbonara"] } });
	const notice = page.getByRole("alert");
	await expect(notice).toContainText(stopped);
	await expect(notice.getByRole("link")).toHaveCount(0);
	await expect(
		page.getByRole("button", { name: "Spaghetti Carbonara", exact: true }),
	).toBeVisible();

	json = { id: "ada", name: "Ada" };
	await page.evaluate(() => window.dispatchEvent(new Event("online")));
	await expect(notice).toHaveCount(0);
});
