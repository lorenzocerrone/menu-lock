import { defineConfig, devices } from "@playwright/test";

// Flows run against the production build, served by `vite preview`: the app on its own,
// as without a connection. The "shared" project has the household's server too.
const APP = "http://localhost:4173";
const SHARED = "http://localhost:4175";

/** With the household's real server, which these don't share. */
const SERVER = /(shared|households)\.spec\.ts/;

export default defineConfig({
	testDir: "tests/e2e",
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? "github" : "list",
	use: {
		baseURL: APP,
		trace: "off",
	},
	projects: [
		{ name: "phone", testIgnore: SERVER, use: { ...devices["Pixel 7"] } },
		{
			name: "desktop",
			testIgnore: SERVER,
			use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
		},
		{
			name: "shared",
			testMatch: SERVER,
			use: { ...devices["Pixel 7"], baseURL: SHARED },
		},
	],
	webServer: [
		{
			command: "npm run build && npm run preview",
			url: APP,
			reuseExistingServer: !process.env.CI,
			timeout: 120_000,
		},
		{
			// Waits for the build above, and always starts with an empty household.
			command: `until curl -sf -o /dev/null ${APP}; do sleep 0.5; done; rm -rf .wrangler/e2e; npm run dev:server -- --port 4175 --persist-to .wrangler/e2e`,
			url: SHARED,
			reuseExistingServer: false,
			timeout: 180_000,
		},
	],
});
