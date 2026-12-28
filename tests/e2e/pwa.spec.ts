import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join } from "node:path";
import { expect, test } from "@playwright/test";

// REWRITE_PLAN §8, phase 5.

test("works offline after the first visit, fonts and illustrations included", async ({
	page,
	context,
}) => {
	await page.goto("/#/recipes");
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

test("a new version takes over when the app is looked at again, and keeps the plan", async ({
	page,
}) => {
	// The build, from a server that can publish another version of it: a new page title.
	let published = 1;
	const types: Record<string, string> = {
		".html": "text/html",
		".js": "text/javascript",
		".css": "text/css",
		".svg": "image/svg+xml",
	};
	const server = createServer(async (request, response) => {
		const { pathname } = new URL(request.url ?? "/", "http://localhost");
		const file = pathname === "/" ? "/index.html" : pathname;
		try {
			let body: string | Buffer = await readFile(join("dist", file));
			if (published > 1 && file === "/index.html")
				body = String(body).replace(/<title>.*<\/title>/, "<title>version 2</title>");
			if (published > 1 && file === "/sw.js")
				body = String(body).replace(/(url:"index.html",revision:")\w+/, "$1version2");
			response.setHeader("Content-Type", types[extname(file)] ?? "application/octet-stream");
			response.end(body);
		} catch {
			response.writeHead(404).end();
		}
	});
	await new Promise<void>((done) => server.listen(0, done));
	try {
		await page.goto(
			`http://localhost:${(server.address() as AddressInfo).port}/#/recipe/carbonara`,
		);
		await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
		await page.getByRole("button", { name: "Add to week" }).click();
		await page.getByRole("button", { name: /^Today/ }).click();
		await page.reload(); // now it is the installed copy
		await expect(page).toHaveTitle("menu.lock");

		published = 2;
		// Each look asks for the new version; the first may come before the app listens.
		await expect
			.poll(async () => {
				await page
					.evaluate(() => document.dispatchEvent(new Event("visibilitychange")))
					.catch(() => {}); // it is reloading
				return page.title().catch(() => "");
			})
			.toBe("version 2");
		await page.goto("about:blank");
		await page.goto(`http://localhost:${(server.address() as AddressInfo).port}/`);
		await expect(page.getByText("1 meal · 14 days")).toBeVisible();
	} finally {
		server.closeAllConnections();
		server.close();
	}
});
