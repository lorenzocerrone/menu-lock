import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { DATA } from "../dataset";
import { AISLES } from "../lib/schema";
import { DRAWN } from "./drawn";

const symbols = new Set(
	[...readFileSync("public/images/art.svg", "utf8").matchAll(/<symbol id="([^"]+)"/g)].map(
		([, id]) => id,
	),
);

it("has a symbol for every key that is said to be drawn, and for every aisle", () => {
	for (const key of DRAWN) expect(symbols, key).toContain(key);
	for (const aisle of [...AISLES, "Other"])
		expect(symbols).toContain(`aisle_${aisle.toLowerCase().replace(/[^a-z]+/g, "_")}`);
});

it("says of nothing that it is drawn when it isn't in the dictionary", () => {
	for (const key of DRAWN) expect(DATA.dictionary.entries.has(key), key).toBe(true);
});
