/**
 * The hand of every illustration: an ink line around flat colour, a shade and a highlight.
 * Shapes are strings of SVG; what is random is seeded, so a drawing never changes by itself.
 */

export const INK = "#43382a";

/** Around everything: the line that shapes inherit. */
export const inked = (width: number, content: string) =>
	`<g fill="none" stroke="${INK}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${content}</g>`;

/** An outlined shape. */
export const s = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;
/** Colour without a line: a shade, a highlight, a label. */
export const f = (d: string, fill: string, opacity = 1) =>
	`<path d="${d}" fill="${fill}" stroke="none"${opacity < 1 ? ` opacity="${opacity}"` : ""}/>`;
/** Only a line. */
export const l = (d: string, stroke = INK, width?: number) =>
	`<path d="${d}"${stroke === INK ? "" : ` stroke="${stroke}"`}${width ? ` stroke-width="${width}"` : ""}/>`;
export const c = (x: number, y: number, r: number, fill: string) =>
	`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}"/>`;
/** A disc without a line. */
export const dot = (x: number, y: number, r: number, fill: string, opacity = 1) =>
	`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" stroke="none"${opacity < 1 ? ` opacity="${opacity}"` : ""}/>`;
export const e = (x: number, y: number, rx: number, ry: number, fill: string, turn = 0) =>
	`<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}"${turn ? ` transform="rotate(${n(turn)} ${n(x)} ${n(y)})"` : ""}/>`;
export const r = (x: number, y: number, w: number, h: number, round: number, fill: string) =>
	`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${round}" fill="${fill}"/>`;
export const at = (x: number, y: number, turn: number, scale: number, content: string) =>
	`<g transform="translate(${n(x)} ${n(y)})${turn ? ` rotate(${n(turn)})` : ""}${scale === 1 ? "" : ` scale(${n(scale)})`}">${content}</g>`;

/** One decimal is enough for a drawing, and keeps the files small. */
export const n = (value: number) => Math.round(value * 10) / 10;

export type Random = () => number;
export function seeded(name: string): Random {
	let state = 2166136261;
	for (const letter of name) state = Math.imul(state ^ letter.charCodeAt(0), 16777619);
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** A closed shape with a soft, uneven edge. */
export function blob(
	x: number,
	y: number,
	rx: number,
	ry: number,
	rnd: Random,
	rough = 0.08,
): string {
	const count = 11;
	const points = Array.from({ length: count }, (_, i) => {
		const angle = (i / count) * Math.PI * 2;
		const far = 1 - rough + rnd() * rough * 2;
		return [x + Math.cos(angle) * rx * far, y + Math.sin(angle) * ry * far] as const;
	});
	const mid = (i: number) => {
		const [a, b] = [points[i % count], points[(i + 1) % count]];
		return a && b ? `${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2)}` : "";
	};
	return `M${mid(0)}${points
		.map((_, i) => {
			const p = points[(i + 1) % count];
			return p ? `Q${n(p[0])} ${n(p[1])} ${mid(i + 1)}` : "";
		})
		.join("")}Z`;
}

/** Places inside a circle, none too near another. */
export function scatter(
	x: number,
	y: number,
	radius: number,
	count: number,
	apart: number,
	rnd: Random,
	flat = 1,
): [number, number][] {
	const found: [number, number][] = [];
	for (let tries = 0; found.length < count && tries < count * 60; tries++) {
		const [angle, far] = [rnd() * Math.PI * 2, Math.sqrt(rnd()) * radius];
		const [px, py] = [x + Math.cos(angle) * far, y + Math.sin(angle) * far * flat];
		if (found.every(([qx, qy]) => Math.hypot(px - qx, (py - qy) / flat) >= apart))
			found.push([px, py]);
	}
	return found;
}
