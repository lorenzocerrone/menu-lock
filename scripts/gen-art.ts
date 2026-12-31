/**
 * Writes the illustrations drawn in scripts/art/, cut from paper:
 *
 *   public/images/dishes/<recipe id>.svg   a recipe, on its plate
 *   public/images/food.svg                 every ingredient and item, as symbols of one file
 *   shots/art.html                         all of them on one page, to look at (not committed)
 *
 *   npm run art
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { chromium } from "@playwright/test";
import { cloth, cut, DISH_BOX, type Drawing, PAPER_STYLE } from "./art/cut";
import { DISHES } from "./art/dishes";
import { inked, seeded } from "./art/draw";
import { FOOD } from "./art/food";
import { sheet } from "./art/sheet";

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const drawings: Record<string, Drawing> = {};
for (const [id, dish] of Object.entries(DISHES))
	drawings[`dish:${id}`] = {
		shapes: inked(2.6, dish.draw(seeded(id))),
		width: 480,
		height: 320,
		dish: true,
	};
for (const [key, shapes] of Object.entries(FOOD))
	drawings[key] = { shapes: inked(1.8, shapes), width: 48, height: 48 };

const browser = await chromium.launch();
const done = await cut(await browser.newPage(), drawings).finally(() => browser.close());

const images = new URL("../public/images/", import.meta.url);
rmSync(new URL("dishes/", images), { recursive: true, force: true });
mkdirSync(new URL("dishes/", images), { recursive: true });
const sizes: number[] = [];
function write(file: string, content: string) {
	writeFileSync(new URL(file, images), content);
	sizes.push(gzipSync(content).length);
}

const dishes: Record<string, string> = {};
for (const [id, dish] of Object.entries(DISHES)) {
	dishes[id] = cloth(dish.cloth) + done[`dish:${id}`];
	write(`dishes/${id}.svg`, `<svg ${NS} viewBox="${DISH_BOX}">${PAPER_STYLE}${dishes[id]}</svg>\n`);
}
const symbols = Object.keys(FOOD)
	.map((key) => `<symbol id="${key}" viewBox="0 0 48 48">${done[key]}</symbol>`)
	.join("\n");
write("food.svg", `<svg ${NS}>\n${PAPER_STYLE}\n${symbols}\n</svg>\n`);

const shots = new URL("../shots/", import.meta.url);
mkdirSync(shots, { recursive: true });
writeFileSync(new URL("art.html", shots), sheet(dishes, symbols, Object.keys(FOOD)));

const food = sizes.pop() ?? 0;
const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`;
console.log(
	`${sizes.length} dishes (${kb(sizes.reduce((a, b) => a + b, 0))} compressed), ${Object.keys(FOOD).length} ingredients, items and aisles (${kb(food)})`,
);
