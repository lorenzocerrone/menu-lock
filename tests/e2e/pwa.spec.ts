import { expect, test } from "@playwright/test";

// REWRITE_PLAN §8, phase 5.

test("works offline after the first visit, fonts and illustrations included", async ({
	page,
	context,
}) => {
	await page.goto("/");
	await expect(page.getByText("39 of 39")).toBeVisible();
	// The service worker is active once everything is precached.
	await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));

	await context.setOffline(true);
	await page.reload();
	await expect(page.getByText("39 of 39")).toBeVisible();

	await page.getByRole("link", { name: /Spaghetti Carbonara/ }).click();
	await expect(page.getByRole("heading", { name: "Spaghetti Carbonara" })).toBeVisible();
	const illustration = page.locator("article img");
	await expect
		.poll(() => illustration.evaluate((img: HTMLImageElement) => img.naturalWidth))
		.toBeGreaterThan(0);
	const fonts = await page.evaluate(async () => {
		await Promise.all([
			document.fonts.load('16px "Space Grotesk"'),
			document.fonts.load('700 16px "Space Mono"'),
		]);
		return (
			document.fonts.check('16px "Space Grotesk"') && document.fonts.check('700 16px "Space Mono"')
		);
	});
	expect(fonts).toBe(true);

	// Planning works offline too, and is still there after a restart.
	await page.getByRole("button", { name: "Add to week" }).click();
	await page.getByRole("button", { name: /^Today/ }).click();
	await expect(page.getByRole("banner").getByRole("status")).toHaveText("offline · 1 to send");
	await page.goto("/#/grocery");
	await page.reload();
	await expect(page.getByText("resolved from 1 meal")).toBeVisible();
});

test("is installable: a manifest with icons", async ({ page, request }) => {
	await page.goto("/");
	const href = await page.locator('link[rel="manifest"]').getAttribute("href");
	const manifest = await (await request.get(href ?? "")).json();
	expect(manifest).toMatchObject({ name: "menu.lock", display: "standalone", start_url: "." });
	for (const icon of manifest.icons) expect((await request.get(`/${icon.src}`)).ok()).toBe(true);
});
