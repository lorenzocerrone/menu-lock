/**
 * Cuts the drawings out of coloured paper (docs/decisions.md, "The round of styling: cut paper").
 *
 * What scripts/art/ draws is only shapes with an ink line. Here each becomes a piece of paper: a slightly
 * angular edge, a thin light rim and a small hard shadow, its colour muted towards the paper. The result is
 * plain paths. It needs a browser, which can measure any shape.
 */
import type { Page } from "@playwright/test";

/** The paper a drawing is cut from, by day and by night. */
export const PAPER = {
	light: {
		keep: "82%",
		pale: "88%",
		tone: "#efd9b4",
		shadow: "rgb(58 40 20/.3)",
		firm: "rgb(58 40 20/.42)",
		edge: "rgb(255 255 255/.55)",
		rim: "rgb(96 66 30/.5)",
		slit: "rgb(58 40 20/.62)",
		cloth: "100%",
	},
	dark: {
		keep: "80%",
		pale: "78%",
		tone: "#7a5f42",
		shadow: "rgb(0 0 0/.45)",
		firm: "rgb(0 0 0/.5)",
		edge: "rgb(255 255 255/.22)",
		rim: "rgb(255 255 255/.25)",
		slit: "rgb(58 40 20/.62)",
		cloth: "62%",
	},
} as const;
export const paperVars = (theme: keyof typeof PAPER) =>
	Object.entries(PAPER[theme])
		.map(([name, value]) => `--art-${name}:${value}`)
		.join(";");
/** For a file that is shown by itself: a page's own variables don't reach into an image. */
export const PAPER_STYLE = `<style>:root{${paperVars("light")}}@media(prefers-color-scheme:dark){:root{${paperVars("dark")}}}</style>`;

/* The cloth under a dish. */

const CLOTHS = {
	sage: ["#8f9c74", "#a4b088"],
	ochre: ["#cf9f4e", "#e6c485"],
	clay: ["#c07a58", "#e0b08f"],
	blue: ["#7f98a3", "#a9bbc0"],
	rose: ["#c98f84", "#e3b9ae"],
	linen: ["#c9b28c", "#e0cfae"],
	teal: ["#6f9a90", "#9dbcb2"],
	plum: ["#8a6f86", "#b09ab0"],
} as const;
export type Cloth = [keyof typeof CLOTHS, "stripes" | "checks" | "dots"];

/** What is shown of a dish: its plate, and the cloth around it. */
export const DISH_BOX = "30 23 420 280";

export function cloth([color, pattern]: Cloth): string {
	const [under, over] = CLOTHS[color].map(
		(hex) => `color-mix(in srgb,${hex} var(--art-cloth),#1d1712)`,
	);
	const pieces = {
		stripes: Array.from({ length: 9 }, (_, i) => `M${i * 56 + 10}-4l20 0-2 328-20 0z`),
		checks: [
			...Array.from({ length: 9 }, (_, i) => `M${i * 56 + 6}-4h26l-1 328h-26z`),
			...Array.from({ length: 6 }, (_, i) => `M-4 ${i * 56 + 8}l488-1v26l-488 1z`),
		],
		dots: Array.from({ length: 60 }, (_, i) => {
			const row = Math.floor(i / 10);
			return `M${(i % 10) * 50 + (row % 2) * 25 - 2} ${row * 56 + 13}l5-5 7 0 5 5-1 7-5 5-7-1-5-4z`;
		}),
	}[pattern];
	// Checks are two layers of strips, so that they are darker where only the cloth is left.
	return (
		`<path d="M0 0H480V320H0z" fill="${under}"/>` +
		`<path d="${pieces.join("")}" fill="${over}"${pattern === "checks" ? ' opacity=".55"' : ""}/>`
	);
}

/** One drawing: its shapes, and how big its box is. `dish`: seen large, on its cloth. */
export type Drawing = { shapes: string; width: number; height: number; dish?: boolean };

/** Every drawing, cut. */
export async function cut(page: Page, drawings: Record<string, Drawing>) {
	// tsx names the functions it compiles with a helper that a page doesn't have.
	await page.evaluate("globalThis.__name = (f) => f");
	return page.evaluate((all) => {
		type Point = [number, number];
		const INK = "#43382a";
		const round = (x: number) => Math.round(x * 10) / 10;
		/** Shapes that show nothing: a mistake in a drawing. */
		const empty: string[] = [];
		let drawing = "";
		const paper = (name: string) => `var(--art-${name})`;
		const lightness = (hex: string) => {
			const long = hex.length === 4 ? [...hex.slice(1)].map((x) => x + x).join("") : hex.slice(1);
			const parts = [0, 2, 4].map((i) => Number.parseInt(long.slice(i, i + 2), 16) / 255);
			return (Math.max(...parts) + Math.min(...parts)) / 2;
		};
		const mixed = (hex: string, keep = "keep") =>
			`color-mix(in srgb,${hex} ${paper(keep)},${paper("tone")})`;

		/** Leaves only the corners that matter: scissors go straight between them. */
		function straighten(points: Point[], off: number): Point[] {
			const [a, b] = [points[0], points.at(-1)];
			if (!a || !b || points.length < 3) return points;
			const base = Math.hypot(b[0] - a[0], b[1] - a[1]);
			let [far, at] = [0, 0];
			for (const [i, p] of points.entries()) {
				if (i === 0 || i === points.length - 1) continue;
				const d =
					base < 0.01
						? Math.hypot(p[0] - a[0], p[1] - a[1])
						: Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / base;
				if (d > far) [far, at] = [d, i];
			}
			if (far < off) return [a, b];
			return [
				...straighten(points.slice(0, at + 1), off).slice(0, -1),
				...straighten(points.slice(at), off),
			];
		}

		/** The outline of any shape, cut with scissors, and how large it is. */
		function outline(el: SVGGraphicsElement, dish: boolean): [string, number] {
			const box = el.getBBox();
			const size = Math.max(box.width, box.height);
			const step = dish ? 2.4 : Math.max(0.7, size / 60);
			const off = Math.min(1.2, Math.max(0.22, size * 0.0055));
			const d = el.getAttribute("d");
			const parts = d ? d.split(/(?=M)/) : [null];
			const cuts = parts.map((part) => {
				const one = el.cloneNode() as SVGGeometryElement;
				if (part) one.setAttribute("d", part);
				el.after(one);
				const length = one.getTotalLength();
				if (length === 0 && !part) empty.push(`${drawing}: ${el.outerHTML}`);
				const count = Math.max(2, Math.ceil(length / step));
				const points = Array.from({ length: count + 1 }, (_, i): Point => {
					const p = length > 0 ? one.getPointAtLength((length * i) / count) : { x: 0, y: 0 };
					return [p.x, p.y];
				});
				one.remove();
				if (length < 0.1) return part ?? ""; // a dot: a line of no length with a round end
				let [x, y] = [0, 0];
				const path = straighten(points, off).map((p, i) => {
					const [dx, dy] = [round(p[0] - x), round(p[1] - y)];
					[x, y] = [round(x + dx), round(y + dy)];
					return `${i === 0 ? "M" : i === 1 ? "l" : dx < 0 ? "" : " "}${dx}${dy < 0 ? "" : " "}${dy}`;
				});
				return path.join("") + (!part || /z\s*$/i.test(part) ? "z" : "");
			});
			return [cuts.join(""), size];
		}

		const inherited = (el: Element, name: string) =>
			el.closest(`[${name}]`)?.getAttribute(name) ?? null;

		function pieces(node: Element, dish: boolean): string {
			const kids = [...node.children];
			return kids
				.map((el, i) => {
					const turn = el.getAttribute("transform");
					const moved = (inside: string) =>
						turn && inside ? `<g transform="${turn}">${inside}</g>` : inside;
					if (el.tagName === "g") return moved(pieces(el, dish));
					const path = (d: string, look: Record<string, string | number | null>) =>
						`<path d="${d}"${Object.entries(look)
							.filter(([, value]) => value !== null)
							.map(([name, value]) => ` ${name}="${value}"`)
							.join("")}/>`;
					const fill = inherited(el, "fill");
					const line = inherited(el, "stroke");
					const width = Number(inherited(el, "stroke-width"));
					const opacity = el.getAttribute("opacity");
					const filled = fill !== null && fill !== "none";
					const lined = line !== null && line !== "none";
					const [d, size] = outline(el as SVGGraphicsElement, dish);
					if (filled && !lined)
						return moved(
							fill === INK && Number(opacity ?? 1) < 0.6
								? path(d, { fill: paper("shadow"), opacity: 0.45 })
								: path(d, { fill: mixed(fill), opacity }),
						);
					if (filled) {
						const pale = lightness(fill) > 0.76;
						const fall = Math.min(3, Math.max(0.7, size * 0.035));
						return moved(
							path(d, {
								fill: paper(dish ? "shadow" : "firm"),
								transform: `translate(${round(fall * 0.5)} ${round(fall)})`,
							}) +
								path(d, {
									fill: mixed(fill, pale && !dish ? "pale" : "keep"),
									stroke: paper(pale ? "rim" : "edge"),
									"stroke-width": round(width * (pale ? 0.34 : 0.28)),
								}),
						);
					}
					// A shine: paper has none.
					if (!lined || /^#fff$/i.test(line)) return "";
					// A thick line in ink with the same in colour over it is a strip of paper: the ink is its shadow.
					const over = kids[i + 1];
					if (line === INK && over?.getAttribute("d") === el.getAttribute("d"))
						return moved(
							path(d, {
								stroke: paper("shadow"),
								"stroke-width": round(width * 0.7),
								transform: "translate(.8 2)",
							}),
						);
					return moved(
						path(d, {
							stroke: line === INK ? paper("slit") : mixed(line),
							"stroke-width": line === INK ? round(width * 0.7) : width,
						}),
					);
				})
				.join("");
		}

		const done = Object.fromEntries(
			Object.entries(all).map(([key, { shapes, width, height, dish = false }]) => {
				drawing = key;
				document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${shapes}</svg>`;
				const svg = document.body.firstElementChild as Element;
				return [
					key,
					`<g fill="none" stroke-linecap="round" stroke-linejoin="round">${pieces(svg, dish)}</g>`,
				];
			}),
		);
		if (empty.length > 0) throw new Error(`Shapes without a line: ${empty.join("\n")}`);
		return done;
	}, drawings);
}
