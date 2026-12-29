/**
 * Adds the new recipes and ingredients to data/published.json: what households' own recipes
 * may count on, and what can therefore never go or change (src/lib/dataFiles.test.ts). It only
 * adds. Run after adding a recipe or an ingredient: `npm run published`.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Ingredient } from "../src/lib/schema";

const FILE = "data/published.json";
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const published: { recipes: string[]; ingredients: Record<string, unknown> } = read(FILE);

const recipes = readdirSync("data/recipes").map((file) => file.replace(/\.json$/, ""));
published.recipes = [...new Set([...published.recipes, ...recipes])].sort();
const entries: Record<string, Ingredient> = read("data/ingredients.json");
for (const [key, { unit, count }] of Object.entries(entries))
	published.ingredients[key] ??= {
		unit,
		...(count?.label === undefined ? {} : { label: count.label }),
		...(count?.per_piece === undefined ? {} : { per_piece: count.per_piece }),
	};
writeFileSync(FILE, `${JSON.stringify(published, null, 2)}\n`);
