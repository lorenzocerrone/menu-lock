import { defineConfig } from "vitest/config";

// The server for real, on this machine (`wrangler dev`): `npm run test:server`.
export default defineConfig({
	test: { include: ["tests/server/**/*.test.ts"], testTimeout: 15_000, hookTimeout: 60_000 },
});
