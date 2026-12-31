/**
 * Writes the illustrations drawn in scripts/art/:
 *
 *   public/images/<recipe id>.svg   a recipe, on its plate
 *   public/images/art.svg           every ingredient, item and tool, as symbols of one file
 *   src/ui/drawn.ts                 which ingredients have a drawing
 *
 *   npm run art
 */
import { writeFileSync } from "node:fs";
import { DISHES, drawDish } from "./art/dishes";
import { inked } from "./art/draw";
import { FOOD } from "./art/food";
import { TOOLS } from "./art/tools";

const images = new URL("../public/images/", import.meta.url);
for (const id of Object.keys(DISHES)) writeFileSync(new URL(`${id}.svg`, images), drawDish(id));

const symbols = [
	...Object.entries(FOOD).map(
		([key, drawing]) => `<symbol id="${key}" viewBox="0 0 48 48">${inked(1.8, drawing)}</symbol>`,
	),
	...Object.entries(TOOLS).map(
		([key, drawing]) =>
			`<symbol id="tool_${key}" viewBox="0 0 96 96">${inked(2.4, drawing)}</symbol>`,
	),
];
writeFileSync(
	new URL("art.svg", images),
	`<svg xmlns="http://www.w3.org/2000/svg">\n${symbols.join("\n")}\n</svg>\n`,
);

const keys = Object.keys(FOOD).filter((key) => !key.startsWith("aisle_"));
writeFileSync(
	new URL("../src/ui/drawn.ts", import.meta.url),
	`/** Made by \`npm run art\`: the ingredients and items that have a drawing in public/images/art.svg. */
export const DRAWN: ReadonlySet<string> = new Set([
${keys.map((key) => `\t"${key}",`).join("\n")}
]);
`,
);
console.log(`${Object.keys(DISHES).length} recipes, ${keys.length} ingredients and items`);
