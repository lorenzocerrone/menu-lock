/** All drawings on one page, large and small, by day and by night: to look at after a change. */
import { readFileSync } from "node:fs";
import { DISH_BOX, paperVars } from "./cut";

const read = (path: string) =>
	JSON.parse(readFileSync(new URL(`../../data/${path}`, import.meta.url), "utf8"));
const escaped = (text: string) => text.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);

const CSS = `
:root{color-scheme:light;--page:#efe8d8;--card:#fbf8ef;--ink:#3b3327;--soft:rgb(62 51 36/.14);${paperVars("light")}}
:root.dark{color-scheme:dark;--page:#221d16;--card:#332c22;--ink:#ede4d0;--soft:rgb(237 228 208/.14);${paperVars("dark")}}
*{box-sizing:border-box;min-width:0}body{margin:0;background:var(--page);color:var(--ink);font:16px/1.4 "Space Grotesk",system-ui,sans-serif}
header,section{max-width:1240px;margin:auto;padding:24px 16px 0}h1{font-size:clamp(28px,5vw,42px);line-height:1.05;margin:0 0 8px}h2{font-size:24px;margin:8px 0 14px}p{margin:0 0 12px;max-width:68ch}
button{font:600 16px "Space Grotesk",system-ui,sans-serif;min-height:44px;padding:0 16px;border:0;border-radius:10px;background:#9a5426;color:#fff;cursor:pointer}button:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.grid{display:grid;gap:22px 18px}.dishes{grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr))}.food{grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:10px}
figure{margin:0;background:var(--card);border:1px solid var(--soft);border-radius:10px;box-shadow:0 1.5px 0 var(--soft)}
figcaption{padding:8px 10px 10px;font-size:15px;line-height:1.2}.food figure{display:grid;justify-items:center;padding:10px 4px 0;text-align:center}.food figcaption{font-size:14px}
.dish{display:block;width:calc(100% + 10px);margin:0 -5px;mask:radial-gradient(circle at 50% calc(100% - 8px),#000 7.8px,#0000 8px) 0 0/16px 100%,linear-gradient(#000 0 0) top/100% calc(100% - 8px) no-repeat}
.big{width:68px;height:68px;overflow:visible}.small{width:32px;height:32px;overflow:visible}section:last-of-type{padding-bottom:50px}`;

export function sheet(
	dishes: Record<string, string>,
	symbols: string,
	keys: readonly string[],
): string {
	const names = read("ingredients.json") as Record<string, { name: string; aisle?: string }>;
	const aisles = new Map<string, string[]>();
	for (const key of keys) {
		const aisle = key.startsWith("aisle_")
			? "For what has no drawing, one per aisle"
			: (names[key]?.aisle ?? "Other");
		aisles.set(aisle, [...(aisles.get(aisle) ?? []), key]);
	}
	const use = (id: string, look: string) =>
		`<svg class="${look}" aria-hidden="true"><use href="#${id}"/></svg>`;
	const name = (key: string) => names[key]?.name ?? key.replace("aisle_", "").replaceAll("_", " ");
	return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>menu.lock: all the drawings</title><meta name="claude:search" content="A contact sheet of every cut-paper illustration of the menu.lock meal planning app: all dishes on their cloths, and every ingredient and household item, large and small, grouped by supermarket aisle, with a switch between light and dark."><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;600;700&display=swap"><style>${CSS}</style></head><body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true">${symbols}</svg>
<header><h1>All the drawings</h1><p>${Object.keys(dishes).length} dishes, then the ingredients and items by aisle, large and as small as on the grocery list.</p><button id="night">Light or dark</button></header>
<section><h2>Dishes</h2><div class="grid dishes">${Object.entries(dishes)
		.map(
			([id, art]) =>
				`<figure><svg class="dish" viewBox="${DISH_BOX}" aria-hidden="true">${art}</svg><figcaption>${escaped(read(`recipes/${id}.json`).title)}</figcaption></figure>`,
		)
		.join("")}</div></section>
${[...aisles]
	.map(
		([aisle, own]) =>
			`<section><h2>${escaped(aisle)}</h2><div class="grid food">${own
				.map(
					(key) =>
						`<figure>${use(key, "big")}${use(key, "small")}<figcaption>${escaped(name(key))}</figcaption></figure>`,
				)
				.join("")}</div></section>`,
	)
	.join("\n")}
<script>{const root=document.documentElement;root.classList.toggle("dark",root.dataset.theme?root.dataset.theme==="dark":matchMedia("(prefers-color-scheme:dark)").matches);document.getElementById("night").onclick=()=>root.classList.toggle("dark")}</script></body></html>\n`;
}
