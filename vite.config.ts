import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

// Cloudflare builds every branch; all but main are previews and say so under the logo.
const branch = process.env.WORKERS_CI_BRANCH;
if (branch && branch !== "main") process.env.VITE_PREVIEW ??= branch;

export default defineConfig({
	plugins: [
		react(),
		tailwindcss(),
		// The installable, offline app: a generated service worker that precaches
		// everything (the app, fonts, illustrations) and updates itself.
		VitePWA({
			// A preview is for looking at the latest push: no service worker, so no stale copy.
			disable: !!process.env.VITE_PREVIEW,
			registerType: "autoUpdate",
			// Browsers fetch the manifest without cookies unless told to, and the login
			// in front of the app would refuse it.
			useCredentials: true,
			injectRegister: false, // registered in src/main.tsx
			includeAssets: ["icons/*", "images/*"],
			manifest: {
				name: "menu.lock",
				short_name: "menu.lock",
				description: "Recipes, the household's meal plan, and the grocery list resolved from it.",
				start_url: ".",
				scope: ".",
				display: "standalone",
				// --paper, the page colour (src/styles/tokens.css).
				background_color: "#efe8d8",
				theme_color: "#efe8d8",
				icons: [
					{ src: "icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
					{ src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
					{ src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
				],
			},
			workbox: {
				globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
				// Routing is in the hash: the only page is index.html. Without a
				// fallback, the worker never answers for addresses it doesn't own.
				navigateFallback: null,
				cleanupOutdatedCaches: true,
				// A new version takes over at once instead of waiting for every window to
				// close. "autoUpdate" sets these only when the plugin registers the worker.
				skipWaiting: true,
				clientsClaim: true,
			},
		}),
	],
	preview: { port: 4173, strictPort: true },
	test: {
		include: ["src/**/*.test.{ts,tsx}", "worker/**/*.test.ts", "scripts/**/*.test.ts"],
		// Only Cloudflare has it; worker/household.test.ts brings its own.
		alias: { "cloudflare:workers": new URL("worker/cloudflare.fake.ts", import.meta.url).pathname },
	},
});
