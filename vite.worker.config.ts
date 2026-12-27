import { defineConfig } from "vite";

// The server (worker/), bundled into one file with the recipes: `src/dataset.ts` reads
// them with Vite's import.meta.glob, which Wrangler's own bundler doesn't know.
export default defineConfig({
	publicDir: false,
	build: {
		ssr: "worker/index.ts",
		outDir: "dist-worker",
		target: "es2024",
		rollupOptions: { external: [/^cloudflare:/], output: { entryFileNames: "index.js" } },
	},
	ssr: { target: "webworker", noExternal: true },
});
