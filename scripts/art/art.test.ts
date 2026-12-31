import { existsSync, readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { DATA } from "../../src/dataset";
import { AISLES } from "../../src/lib/schema";
import { DISHES } from "./dishes";
import { FOOD } from "./food";

const aisleKey = (aisle: string) => `aisle_${aisle.toLowerCase().replace(/[^a-z]+/g, "_")}`;
const images = new URL("../../public/images/", import.meta.url);
const symbols = [
	...readFileSync(new URL("food.svg", images), "utf8").matchAll(/<symbol id="([^"]+)"/g),
].map(([, id]) => id);

it("draws only dishes that are recipes, and ingredients that are in the dictionary", () => {
	for (const id of Object.keys(DISHES)) expect(DATA.recipeById.has(id), id).toBe(true);
	const aisles = [...AISLES, "Other"].map(aisleKey);
	for (const key of Object.keys(FOOD))
		expect(aisles.includes(key) || DATA.dictionary.entries.has(key), key).toBe(true);
});

it("has a drawing for every aisle, for what has none of its own", () => {
	for (const aisle of [...AISLES, "Other"]) expect(Object.keys(FOOD)).toContain(aisleKey(aisle));
});

it("has written every drawing to public/images (npm run art)", () => {
	expect(symbols).toEqual(Object.keys(FOOD));
	expect(readdirSync(new URL("dishes/", images)).sort()).toEqual(
		Object.keys(DISHES)
			.map((id) => `${id}.svg`)
			.sort(),
	);
});

it("never uses a filter or an outside file, which are slow or missing on a phone", () => {
	for (const file of ["food.svg", ...Object.keys(DISHES).map((id) => `dishes/${id}.svg`)]) {
		expect(existsSync(new URL(file, images)), file).toBe(true);
		expect(readFileSync(new URL(file, images), "utf8"), file).not.toMatch(/<filter|href=|NaN/);
	}
});
