import type { Page } from "@playwright/test";

/** The local date `days` from today, as YYYY-MM-DD (the browser runs in the same time zone). */
export function iso(days = 0): string {
	const d = new Date();
	d.setDate(d.getDate() + days);
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

let seeds = 0;

/**
 * Open a route on a phone that already has a plan (as src/lib/planCodec.ts
 * stores it; ids may be left out): `open(page, "/grocery", { dates: … })`.
 * `more` is what else it has stored (src/lib/stored.ts).
 * These flows have no server: the app works on what it has.
 */
export async function open(
	page: Page,
	route: string,
	plan?: unknown,
	more: object = {},
): Promise<void> {
	if (plan !== undefined) {
		// Before the app starts, and only once: a reload keeps what it stored since.
		await page.addInitScript(
			([seed, stored]) => {
				try {
					if (sessionStorage.getItem(seed)) return;
					sessionStorage.setItem(seed, "done");
					localStorage.setItem("menu-lock.state", stored);
				} catch {
					// about:blank has no storage
				}
			},
			[`seed-${++seeds}`, JSON.stringify({ version: 1, plan, ...more })] as const,
		);
		await page.goto("about:blank"); // a new hash alone would not start the app again
	}
	await page.goto(`/#${route}`);
}

/** The grocery receipt row of an ingredient, by its exact name. */
export function row(page: Page, name: string) {
	return page.getByRole("button", { name: new RegExp(`(^|✓ )${name} `) });
}
