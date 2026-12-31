/** The recipes, each as it comes to the table, seen from above: 480 × 320, the plate in the middle. */
import {
	at,
	blob,
	c,
	dot,
	e,
	f,
	INK,
	inked,
	l,
	n,
	type Random,
	r,
	s,
	scatter,
	seeded,
} from "./draw";
import { FOOD } from "./food";

const [X, Y, R] = [240, 160, 122];
const W = "#fffaf0";
const shade = (d: string, opacity = 0.13) => f(d, INK, opacity);
const shine = (d: string, width = 4, opacity = 0.6) =>
	`<path d="${d}" stroke="#fff" stroke-width="${width}" opacity="${opacity}"/>`;

/* The table. */

type Cloth = "gingham" | "stripes" | "dots" | "plain" | "tiles" | "wood";
function table(color: string, light: string, cloth: Cloth): string {
	const lines = (step: number, path: (i: number) => string, width: number, opacity: number) =>
		`<path d="${Array.from({ length: Math.ceil(480 / step) + 1 }, (_, i) => path(i * step)).join("")}" stroke="${light}" stroke-width="${width}" opacity="${opacity}" fill="none"/>`;
	const down = (x: number) => `M${x} 0V320`;
	const across = (y: number) => (y <= 320 ? `M0 ${y}H480` : "");
	const pattern = {
		plain: "",
		gingham: lines(40, down, 20, 0.35) + lines(40, across, 20, 0.35),
		stripes: lines(32, down, 9, 0.45) + lines(32, (x) => `M${x + 9} 0V320`, 2, 0.45),
		tiles: lines(80, down, 3, 0.6) + lines(80, across, 3, 0.6),
		wood:
			lines(64, across, 2.5, 0.6) +
			`<path d="M40 30h90M260 24h60M150 96h130M330 100h110M20 160h80M390 170h60M60 222h150M300 290h120M20 285h70" stroke="${light}" stroke-width="2" opacity=".5"/>`,
		dots: `<path d="${Array.from({ length: 77 }, (_, i) => `M${(i % 11) * 48 + (Math.floor(i / 11) % 2) * 24} ${Math.floor(i / 11) * 50 + 12}h0`).join("")}" stroke="${light}" stroke-width="9" stroke-linecap="round" opacity=".55"/>`,
	}[cloth];
	return `<rect width="480" height="320" fill="${color}"/>${pattern}`;
}

const plate = (rim = W, inside = "#f6eedd", line = "") =>
	dot(X + 5, Y + 9, R + 1, INK, 0.2) +
	c(X, Y, R, rim) +
	(line ? `<circle cx="${X}" cy="${Y}" r="${R - 9}" stroke="${line}" stroke-width="3.5"/>` : "") +
	`<circle cx="${X}" cy="${Y}" r="${R - 24}" fill="${inside}" stroke-width="1.6"/>` +
	shine(`M${X - 100} ${Y - 42}a108 108 0 0 1 42-50`, 4, 0.8);
const bowl = (rim: string, inside: string) =>
	dot(X + 5, Y + 9, R - 3, INK, 0.2) +
	c(X, Y, R - 4, rim) +
	`<circle cx="${X}" cy="${Y}" r="${R - 16}" fill="${inside}"/>` +
	shine(`M${X - 100} ${Y - 38}a106 106 0 0 1 40-50`, 4);
const board = (color = "#c8965a") =>
	r(X - 137, Y - 88, 284, 200, 20, INK).replace("/>", ' opacity=".2" stroke="none"/>') +
	r(X - 142, Y - 98, 284, 200, 20, color) +
	l(
		`M${X - 118} ${Y - 70}h110M${X + 20} ${Y - 76}h90M${X - 120} ${Y + 82}h70M${X - 20} ${Y + 78}h130M${X - 124} ${Y}h30`,
		"#a5743c",
		2.5,
	) +
	c(X + 122, Y - 78, 7, "#a5743c");

/** What it is made of, raw, in the corners of the table. */
function around(...keys: [string, string?, string?, string?]): string {
	const places = [
		[2, 6, -14],
		[386, 220, 10],
		[390, 8, 12],
		[4, 226, -8],
	];
	return keys
		.map((key, i) => {
			const [x = 0, y = 0, turn = 0] = places[i] ?? [];
			if (!key) return "";
			return (
				e(x + 47, y + 82, 34, 8, INK).replace("/>", ' opacity=".16" stroke="none"/>') +
				`<g transform="translate(${x} ${y}) rotate(${turn} 44 44) scale(1.85)" stroke-width="1.6">${FOOD[key]}</g>`
			);
		})
		.join("");
}

/* What lies on it. */

function noodles(color: string, rnd: Random, radius = 84, count = 30): string {
	return (
		s(blob(X, Y, radius, radius * 0.94, rnd, 0.05), color) +
		shade(blob(X + 4, Y + 6, radius * 0.95, radius * 0.9, rnd, 0.05), 0.12) +
		Array.from({ length: count }, (_, i) => {
			const size = radius * (0.95 - (i / count) * 0.75);
			const [cx, cy] = [X + (rnd() - 0.5) * 22, Y + (rnd() - 0.5) * 18];
			const from = rnd() * Math.PI * 2;
			const to = from + 1.3 + rnd() * 1.9;
			const p = (angle: number) =>
				`${n(cx + Math.cos(angle) * size)} ${n(cy + Math.sin(angle) * size * 0.9)}`;
			const d = `M${p(from)}A${n(size)} ${n(size * 0.9)} 0 ${to - from > Math.PI ? 1 : 0} 1 ${p(to)}`;
			return l(d, INK, 9.5) + l(d, color, 5.5);
		}).join("")
	);
}
const penne = (color: string, inside: string) => (x: number, y: number, turn: number) =>
	at(
		x,
		y,
		turn,
		1,
		s("M-19-8h34l8 16h-34z", color) +
			e(19, 0, 4, 8.5, inside, -20) +
			l("M-12-2.500h26M-9 3h26", inside, 1.6),
	);
const ear = (color: string, inside: string) => (x: number, y: number, turn: number) =>
	at(x, y, turn, 1, c(0, 0, 13, color) + s("M-9-1c4-9 15-7 17 1-5 6-13 6-17-1z", inside));
const spread = (
	draw: (x: number, y: number, turn: number, i: number) => string,
	rnd: Random,
	count: number,
	apart: number,
	radius = 74,
	x = X,
	y = Y,
) =>
	scatter(x, y, radius, count, apart, rnd)
		.map(([px, py], i) => draw(px, py, rnd() * 360, i))
		.join("");

/** Rice: a soft mound with its grains. */
function risotto(color: string, grain: string, rnd: Random): string {
	const grains = scatter(X, Y, 86, 190, 9, rnd)
		.map(([x, y]) => {
			const turn = rnd() * Math.PI;
			return `M${n(x)} ${n(y)}l${n(Math.cos(turn) * 6)} ${n(Math.sin(turn) * 6)}`;
		})
		.join("");
	return (
		s(blob(X, Y, 93, 90, rnd, 0.04), color) +
		shade(blob(X + 8, Y + 10, 82, 78, rnd, 0.05), 0.08) +
		l(grains, grain, 4.2)
	);
}
const sauce = (color: string, rnd: Random, size = 88, rough = 0.09) =>
	s(blob(X, Y, size, size * 0.94, rnd, rough), color) +
	shade(blob(X + 7, Y + 9, size * 0.84, size * 0.78, rnd, rough), 0.1) +
	shine(`M${X - size * 0.72} ${Y - 12}c4-20 14-34 28-42`, 4, 0.35);

const leaf =
	(fill = "#5f9a48") =>
	(x: number, y: number, turn: number) =>
		at(
			x,
			y,
			turn,
			1,
			s("M-17 0c6-13 24-14 34 0-10 14-28 13-34 0z", fill) + l("M-13 0h22", "#cfe3a8", 1.8),
		);
const cube = (top: string, side: string) => (x: number, y: number, turn: number) =>
	at(
		x,
		y,
		turn,
		1,
		r(-10, -9, 20, 18, 4, side) + f("M-7-7h12a2 2 0 0 1 2 2v7H-9v-7a2 2 0 0 1 2-2z", top),
	);
const strip = (meat: string, fat: string) => (x: number, y: number, turn: number) =>
	at(
		x,
		y,
		turn,
		1,
		s("M-15-6c7-5 9 3 16 0s11-2 14 0v11c-6-3-9 2-15 0s-10 2-15 1z", meat) +
			l("M-13 0c6-4 9 3 15 0s8-2 11 0", fat, 3),
	);
const half = (x: number, y: number, turn: number) =>
	at(
		x,
		y,
		turn,
		1,
		c(0, 0, 13, "#d2452f") +
			c(0, 0, 9.5, "#ee8468").replace("/>", ' stroke="none"/>') +
			f("M-1.5-2c-5-4-7 0-5 4 2 2 5 0 5-4zM1.5-2c5-4 7 0 5 4-2 2-5 0-5-4z", "#f9d08a"),
	);
const shaving =
	(fill = "#f8ebc8") =>
	(x: number, y: number, turn: number) =>
		at(
			x,
			y,
			turn,
			1,
			s("M-18-4c10-6 26-5 36 1-4 7-8 9-14 9-8 0-18-2-22-10z", fill) +
				l("M-12-3c8-2 16-2 24 1", "#cfb57a", 1.5),
		);
const olive =
	(fill = "#4c3a4c") =>
	(x: number, y: number, turn: number) =>
		at(
			x,
			y,
			turn,
			1,
			e(0, 0, 11, 9.5, fill) + c(6, -1, 2.8, "#a9927a") + shine("M-6-3c1-2 2-3 4-3", 2.2),
		);
const ring = (fill: string, line: string) => (x: number, y: number, turn: number) =>
	at(
		x,
		y,
		turn,
		1,
		l("M-15 6c-3-16 14-22 26-10", INK, 7) +
			l("M-15 6c-3-16 14-22 26-10", fill, 4) +
			l("M-12 5c-2-12 11-17 20-9", line, 1),
	);
const kernel = (x: number, y: number, turn: number) =>
	at(
		x,
		y,
		turn,
		1,
		s("M-12 0c0-8 6-10 12-8s12 1 12 8-6 9-12 7-12 1-12-7z", "#c99a5e") +
			l("M-8 0c3-3 5 2 8 0s5-2 8 0M0-7V6", "#83582c", 1.7),
	);
/** Pepper, zest, cocoa, herbs: only dots. */
const dust = (color: string, rnd: Random, count = 40, size = 3, radius = 80) =>
	`<path d="${scatter(X, Y, radius, count, 6, rnd)
		.map(([x, y]) => `M${n(x)} ${n(y)}h.5`)
		.join("")}" stroke="${color}" stroke-width="${size}"/>`;
/** Grated: short threads, heaped in the middle. */
const grated = (color: string, rnd: Random, count = 44, radius = 46, x = X, y = Y) =>
	`<path d="${scatter(x, y, radius, count, 6, rnd)
		.map(([px, py]) => `M${n(px)} ${n(py)}l${n((rnd() - 0.5) * 18)} ${n((rnd() - 0.5) * 14)}`)
		.join("")}" stroke="${color}" stroke-width="3.5"/>`;
const oil = (x: number, y: number, size: number) =>
	dot(x, y, size, "#c9b13a", 0.75) + dot(x - size / 3, y - size / 3, size / 4, "#fff", 0.8);
const sprig = (x: number, y: number, turn: number, scale = 1) =>
	at(
		x,
		y,
		turn,
		scale,
		l("M-38 0h74", INK, 4) +
			[-28, -16, -4, 8, 20, 30]
				.map(
					(k, i) =>
						l(`M${k} 0l9-13M${k} 0l9 13`, INK, 6.5) +
						l(`M${k} 0l9-13M${k} 0l9 13`, i % 2 ? "#6f9a78" : "#527e5e", 3.5),
				)
				.join(""),
	);
const wheel = (x: number, y: number, size: number, rind: string, flesh: string, line: string) =>
	c(x, y, size, rind) +
	dot(x, y, size * 0.8, flesh) +
	l(
		[0, 60, 120]
			.map((turn) => {
				const [dx, dy] = [
					Math.cos((turn * Math.PI) / 180) * size * 0.72,
					Math.sin((turn * Math.PI) / 180) * size * 0.72,
				];
				return `M${n(x - dx)} ${n(y - dy)}L${n(x + dx)} ${n(y + dy)}`;
			})
			.join(""),
		line,
		2.2,
	);
const cutlet = (color: string, dark: string) => (x: number, y: number, turn: number) =>
	at(
		x,
		y,
		turn,
		1,
		s("M-46-4c0-20 22-30 46-27 26 2 46 12 44 30-2 20-26 30-48 28-24-2-42-12-42-31z", color) +
			shade("M38-14c12 24-22 44-60 34 8 6 16 8 26 9 22 2 38-8 40-28 0-6-2-11-6-15z") +
			l("M-26-10c12-8 26-10 40-8M-24 6c14-8 32-8 48-6", dark, 3),
	);
const chip = (x: number, y: number, turn: number) =>
	at(
		x,
		y,
		turn,
		1,
		s("M-24 16L0-24 26 14c-14 8-34 9-50 2z", "#eebb58") + l("M-6 2h1M6 6h1M0-8h1", "#a8741f", 3),
	);
const wrap = (x: number, y: number, turn: number, filling: string) =>
	at(
		x,
		y,
		turn,
		1,
		s("M-96-26c40-8 120-8 170 0 8 14 8 38 0 52-50 8-130 8-170 0-8-14-8-38 0-52z", "#efcf9b") +
			shade("M-98 10c60 10 130 10 178-2 0 6-2 13-6 18-50 8-130 8-170 0-1-5-2-10-2-16z") +
			l("M-88-12c40-8 90-8 140-4", "#c89a58", 2.2) +
			[
				[-70, 4],
				[-44, -14],
				[-20, 8],
				[10, -10],
				[34, 10],
			]
				.map(([px = 0, py = 0]) => e(px, py, 7, 4, "#c08a48", 14).replace("/>", ' stroke="none"/>'))
				.join("") +
			e(76, 0, 15, 27, "#f6e2b8") +
			filling,
	);
const breadSlice = (x: number, y: number, turn: number, top: string) =>
	at(
		x,
		y,
		turn,
		1,
		s("M-42-42c0-26 84-26 84 0 0 10-5 12-5 18v64c0 14-74 14-74 0v-64c0-6-5-8-5-18z", "#b9743a") +
			s("M-35-41c0-19 70-19 70 0 0 7-4 10-4 16v62c0 10-62 10-62 0v-62c0-6-4-9-4-16z", "#f3d9ab") +
			top,
	);
const dip = (color: string, line: string, rnd: Random) =>
	sauce(color, rnd, 92, 0.02) +
	l(`M${X - 58} ${Y + 8}c0-52 104-64 112-6 6 44-78 58-84 14-2-30 52-36 54-6`, line, 5);
const tiramisuLayers = (y: number, color: string, h: number) => r(-82, y, 164, h, 5, color);

type Dish = { table: [string, string, Cloth]; draw: (rnd: Random) => string };
const [SAGE, OCHRE, CLAY, BLUE, ROSE, LINEN, TEAL, PLUM] = [
	"#a9b78f",
	"#e3b866",
	"#cf8463",
	"#8fa9b8",
	"#dda596",
	"#d9c7a3",
	"#7fa39a",
	"#a38597",
];
const LIGHT = "#fbf3e0";

export const DISHES: Record<string, Dish> = {
	carbonara: {
		table: [BLUE, LIGHT, "gingham"],
		draw: (rnd) =>
			around("egg", "guanciale", "pecorino", "black_pepper") +
			plate(W, "#f6eedd", "#5d7f9a") +
			noodles("#f3d27c", rnd) +
			spread(strip("#c9654c", "#fbdcc4"), rnd, 9, 36, 70) +
			grated("#fffaf0", rnd, 26, 34) +
			dust(INK, rnd, 46, 3.2),
	},
	pasta_amatriciana: {
		table: [LINEN, LIGHT, "stripes"],
		draw: (rnd) =>
			around("peeled_tomatoes", "guanciale", "bucatini", "chili_flakes") +
			plate(W, "#f6eedd", "#c1463a") +
			noodles("#e58a5a", rnd) +
			spread(strip("#a8432f", "#f6cdb4"), rnd, 9, 36, 70) +
			grated("#fffaf0", rnd, 34, 38) +
			dust("#a8281c", rnd, 18, 4),
	},
	spaghetti_anchovies_taralli: {
		table: [TEAL, LIGHT, "dots"],
		draw: (rnd) =>
			around("taralli", "lemon", "anchovies", "parsley") +
			plate(W, "#f6eedd", "#4f7e9a") +
			noodles("#f0d58c", rnd) +
			spread(
				(x, y, turn) =>
					at(
						x,
						y,
						turn,
						1,
						s("M-22 0c8-7 26-7 44-1-14 9-34 9-44 1z", "#a86a52") + l("M-14 0h28", "#e3b59b", 1.8),
					),
				rnd,
				6,
				44,
				62,
			) +
			spread(
				(x, y, turn) => at(x, y, turn, 1, s("M-6-4l8-2 5 5-4 6-8-1z", "#d99a4a")),
				rnd,
				22,
				17,
				58,
			) +
			dust("#4f8a3f", rnd, 40, 4.2),
	},
	pasta_alla_norma: {
		table: [OCHRE, LIGHT, "tiles"],
		draw: (rnd) =>
			around("eggplant", "basil", "ricotta_salata", "peeled_tomatoes") +
			plate("#5d7f9a", "#e8e2d0") +
			sauce("#cf4a34", rnd) +
			spread(penne("#f0b25e", "#c5702f"), rnd, 20, 27, 74) +
			spread(cube("#e9d9a8", "#5b3560"), rnd, 11, 34, 68) +
			grated("#fffdf5", rnd, 50, 44) +
			spread(leaf(), rnd, 4, 44, 40),
	},
	pasta_asparagus_guanciale: {
		table: [SAGE, LIGHT, "stripes"],
		draw: (rnd) =>
			around("asparagus", "guanciale", "pecorino", "short_pasta") +
			plate(W, "#f6eedd", "#77a548") +
			sauce("#f3e3b0", rnd) +
			spread(penne("#f3d27c", "#cf9d42"), rnd, 20, 27, 74) +
			spread(
				(x, y, turn) =>
					at(
						x,
						y,
						turn,
						1,
						s("M-24-5h32c8 0 13 3 17 5-4 3-9 5-17 5h-32z", "#79ad55") +
							l("M4-4l5 4-5 4M12-3l4 3", "#4a6b2d", 1.8),
					),
				rnd,
				9,
				38,
				68,
			) +
			spread(strip("#c9654c", "#fbdcc4"), rnd, 7, 42, 66) +
			dust(INK, rnd, 28, 3),
	},
	pasta_cherry_tomatoes_mozzarella: {
		table: [CLAY, LIGHT, "gingham"],
		draw: (rnd) =>
			around("cherry_tomatoes", "mozzarella", "basil", "garlic") +
			plate() +
			sauce("#f0b088", rnd) +
			spread(penne("#f3d27c", "#cf9d42"), rnd, 20, 27, 74) +
			spread(half, rnd, 10, 34, 70) +
			spread(cube("#fffdf5", "#efe6d2"), rnd, 8, 40, 66) +
			spread(leaf(), rnd, 5, 42, 60),
	},
	pasta_pesto: {
		table: [ROSE, LIGHT, "dots"],
		draw: (rnd) =>
			around("basil", "pine_nuts", "parmesan", "green_beans") +
			plate(W, "#f6eedd", "#5f8f45") +
			sauce("#86a848", rnd) +
			spread(penne("#b9cb6e", "#7d9a3a"), rnd, 21, 26, 74) +
			spread(
				(x, y, turn) => at(x, y, turn, 1, s("M-24-3c14-4 34-4 48 0v6c-14 4-34 4-48 0z", "#4f8a3f")),
				rnd,
				6,
				44,
				64,
			) +
			spread(cube("#f6e6b4", "#dcc27c"), rnd, 5, 46, 62) +
			spread(
				(x, y, turn) => at(x, y, turn, 1, s("M0-8c5 4 5 13 0 15-5-2-5-11 0-15z", "#f2deb0")),
				rnd,
				12,
				28,
				66,
			) +
			leaf("#69a34f")(X - 6, Y - 6, -30) +
			leaf()(X + 14, Y + 4, 20),
	},
	pasta_sugo_finto: {
		table: [BLUE, LIGHT, "stripes"],
		draw: (rnd) =>
			around("carrot", "tomato_passata", "onion", "celery") +
			plate() +
			spread(penne("#f3d27c", "#cf9d42"), rnd, 22, 26, 84) +
			s(blob(X, Y, 56, 50, rnd, 0.12), "#c9432e") +
			spread(
				(x, y, turn) =>
					at(
						x,
						y,
						turn,
						1,
						r(-5, -5, 10, 10, 2, ["#e58333", "#9cc37a", "#f0d9a5"][Math.floor(turn) % 3] ?? W),
					),
				rnd,
				16,
				17,
				42,
			) +
			grated("#fffaf0", rnd, 26, 24) +
			leaf()(X + 8, Y - 10, -20) +
			leaf("#69a34f")(X - 12, Y + 2, 200),
	},
	orecchiette_turnip_greens_sausage: {
		table: [OCHRE, LIGHT, "stripes"],
		draw: (rnd) =>
			around("turnip_greens", "sausage", "orecchiette", "chili_flakes") +
			plate("#5f7f63", "#e8e8d2") +
			sauce("#b9b765", rnd) +
			spread(ear("#f3d892", "#d3a550"), rnd, 24, 25, 78) +
			spread(
				(x, y, turn) =>
					at(
						x,
						y,
						turn,
						1,
						s("M-22 4c-2-10 8-14 14-10 4-6 14-4 14 2 8-2 14 6 10 12-10 6-30 6-38-4z", "#4f8a3f") +
							l("M-14 2c10-3 18-2 26 2", "#a9cf7a", 2),
					),
				rnd,
				9,
				38,
				72,
			) +
			spread(
				(x, y, turn) =>
					at(
						x,
						y,
						turn,
						1,
						s(blob(0, 0, 11, 9, rnd, 0.16), "#a8563f") + dot(-2, -2, 1.8, "#e0a58c"),
					),
				rnd,
				11,
				32,
				70,
			) +
			dust("#c8372b", rnd, 20, 4),
	},
	lasagna: {
		table: [SAGE, LIGHT, "gingham"],
		draw: (rnd) =>
			around("lasagna_sheets", "tomato_passata", "parmesan", "ground_beef") +
			plate() +
			s(blob(X, Y + 44, 86, 30, rnd, 0.1), "#cf4a34") +
			at(
				X,
				Y + 2,
				-5,
				1,
				[0, 1, 2, 3]
					.map(
						(i) =>
							s(
								`M-76 ${34 - i * 21}c26 6 50-4 76 0s50 5 76-1v-13c-26 5-50-3-76 0s-50 5-76 0z`,
								"#f3d27c",
							) +
							s(
								`M-74 ${22 - i * 21}c24 5 50-5 74 0s50 4 74-1v-9c-24 5-50-4-74 0s-50 5-74 0z`,
								i % 2 ? "#fbeecb" : "#b8432f",
							),
					)
					.join("") +
					s(
						"M-78-42c0-10 12-10 20-14 40-10 90-8 126 2 10 4 12 8 10 14-3 8-9 4-14 8s-4 14-9 13-3-12-9-13c-10-2-14 0-20 5s-7 11-13 8-4-10-11-12c-16-3-26 2-40 1s-7 12-14 12-6-12-14-14-12-3-12-10z",
						"#f3c465",
					) +
					[
						[-50, -46],
						[-22, -54],
						[10, -50],
						[38, -46],
						[60, -44],
					]
						.map(([x = 0, y = 0]) => e(x, y, 8, 4, "#c5702f").replace("/>", ' stroke="none"/>'))
						.join(""),
			) +
			leaf()(X + 12, Y - 54, -20) +
			leaf("#69a34f")(X - 10, Y - 50, 200),
	},
	saffron_risotto: {
		table: [PLUM, LIGHT, "dots"],
		draw: (rnd) =>
			around("saffron", "butter", "parmesan", "arborio_rice") +
			plate(W, "#f6eedd", "#a3485c") +
			risotto("#f0b730", "#fbe08a", rnd) +
			[
				[-30, -26, 20],
				[34, -8, 80],
				[-10, 34, -30],
				[20, 40, 10],
				[-44, 14, 60],
				[6, -48, -10],
				[44, 30, 40],
			]
				.map(([x = 0, y = 0, turn = 0]) =>
					at(X + x, Y + y, turn, 1, l("M-13 0c6-7 12 5 24-2", "#b8371f", 3.5)),
				)
				.join("") +
			at(X - 2, Y - 2, 12, 1, r(-15, -13, 30, 26, 4, "#fbe9a0") + shine("M-9-6h12", 3)),
	},
	pumpkin_sausage_risotto: {
		table: [TEAL, LIGHT, "gingham"],
		draw: (rnd) =>
			around("pumpkin", "sausage", "rosemary", "arborio_rice") +
			plate() +
			risotto("#ee9f45", "#fbd9a0", rnd) +
			spread(cube("#f3a24a", "#d8701f"), rnd, 11, 34, 72) +
			spread(
				(x, y) => s(blob(x, y, 13, 11, rnd, 0.16), "#a8563f") + dot(x - 3, y - 2, 2, "#e0a58c"),
				rnd,
				11,
				34,
				72,
			) +
			sprig(X, Y - 4, -28, 0.9),
	},
	radicchio_speck_risotto: {
		table: [LINEN, LIGHT, "tiles"],
		draw: (rnd) =>
			around("radicchio", "speck", "parmesan", "white_wine") +
			plate("#8b2f4a", "#f3e4dc") +
			risotto("#dba3a6", "#f9e3dc", rnd) +
			spread(
				(x, y, turn) =>
					at(
						x,
						y,
						turn,
						1,
						s("M-20-3c12-7 28-6 40 0-8 9-30 10-40 0z", "#8b2f4a") +
							l("M-15-1c10-3 20-3 28 0", "#f3cfd0", 2.5),
					),
				rnd,
				11,
				34,
				74,
			) +
			spread(strip("#a34438", "#f3d9c6"), rnd, 8, 38, 54) +
			dust(INK, rnd, 24, 3),
	},
	radicchio_gorgonzola_walnut_risotto: {
		table: [BLUE, LIGHT, "wood"],
		draw: (rnd) =>
			around("walnuts", "radicchio", "gorgonzola", "arborio_rice") +
			plate() +
			risotto("#e3bdb4", "#fbeee6", rnd) +
			spread(
				(x, y, turn) =>
					at(
						x,
						y,
						turn,
						1,
						s("M-20-3c12-7 28-6 40 0-8 9-30 10-40 0z", "#a13a58") +
							l("M-15-1c10-3 20-3 28 0", "#f3cfd0", 2.5),
					),
				rnd,
				9,
				36,
				74,
			) +
			spread(
				(x, y) =>
					s(blob(x, y, 13, 11, rnd, 0.14), "#fbf5e2") +
					l(`M${n(x - 6)} ${n(y)}c3-4 6 3 11-1`, "#5f8398", 3),
				rnd,
				7,
				40,
				62,
			) +
			spread(kernel, rnd, 9, 36, 66),
	},

	beef_pizzaiola: {
		table: [SAGE, LIGHT, "gingham"],
		draw: (rnd) =>
			around("peeled_tomatoes", "garlic", "oregano", "beef_steak") +
			plate(W, "#f6eedd", "#c1463a") +
			sauce("#cf4a34", rnd, 92) +
			cutlet("#a8694c", "#7a452d")(X - 26, Y - 26, -18) +
			cutlet("#9c5e43", "#70402a")(X + 26, Y + 30, 14) +
			s(blob(X - 8, Y - 14, 28, 18, rnd, 0.16), "#e0654a") +
			s(blob(X + 34, Y + 26, 26, 17, rnd, 0.16), "#e0654a") +
			spread((x, y) => c(x, y, 6, "#7f8f42") + dot(x - 2, y - 2, 1.6, "#dbe3a8"), rnd, 12, 32, 74) +
			dust("#4c6b35", rnd, 44, 3.6) +
			leaf()(X + 4, Y + 2, -30),
	},
	beef_stew_wine_olives: {
		table: [LINEN, LIGHT, "wood"],
		draw: (rnd) =>
			around("red_wine", "stewing_beef", "olives", "carrot") +
			bowl("#8a4a34", "#6b2f22") +
			s(blob(X, Y, 98, 96, rnd, 0.02), "#8f3f2a") +
			spread(
				(x, y, turn) =>
					at(
						x,
						y,
						turn,
						1,
						s(blob(0, 0, 21, 18, rnd, 0.1), "#7d4630") +
							l("M-10-4c6-3 12-2 18 1M-8 5c6-2 10-2 14 0", "#b87a5a", 2.5),
					),
				rnd,
				11,
				43,
				76,
			) +
			spread(
				(x, y, turn) =>
					at(
						x,
						y,
						turn,
						1,
						`${c(0, 0, 11, "#e58333")}<circle r="5" stroke="#b45c1a" stroke-width="1.6"/>`,
					),
				rnd,
				8,
				40,
				76,
			) +
			spread(olive(), rnd, 8, 38, 76) +
			sprig(X + 14, Y - 8, -34, 0.95) +
			shine(`M${X - 82} ${Y - 18}c5-20 14-36 28-46`, 4, 0.35),
	},
	asian_beef_broccoli_rice: {
		table: [CLAY, LIGHT, "dots"],
		draw: (rnd) => {
			const grains = scatter(X - 34, Y + 6, 66, 110, 9, rnd)
				.map(([x, y]) => `M${n(x)} ${n(y)}l${n((rnd() - 0.5) * 11)} ${n((rnd() - 0.5) * 9)}`)
				.join("");
			return (
				around("broccoli", "ginger", "soy_sauce", "scallion") +
				bowl("#3f6b78", "#e8e2d0") +
				s(blob(X, Y, 100, 98, rnd, 0.02), "#fbf6ea") +
				l(grains, "#d8ccb0", 4) +
				s(
					`M${X - 8} ${Y - 97}c60 0 105 40 104 98-1 54-46 96-98 96 20-30-20-60-2-96s-24-60-4-98z`,
					"#7b4229",
				) +
				spread(
					(x, y) => s(blob(x, y, 11, 9, rnd, 0.16), "#94553a") + dot(x - 3, y - 2, 2, "#cf9270"),
					rnd,
					24,
					19,
					48,
					X + 48,
					Y,
				) +
				scatter(X + 44, Y, 58, 6, 40, rnd)
					.map(([x, y]) => at(x - 20, y - 20, 0, 0.88, FOOD.broccoli ?? ""))
					.join("") +
				spread((x, y) => c(x, y, 6, "#a9cf7a") + dot(x, y, 2.3, "#f3f7dc"), rnd, 16, 24, 84) +
				dust("#c8372b", rnd, 22, 4)
			);
		},
	},
	chicken_thighs_bacon_mustard: {
		table: [TEAL, LIGHT, "tiles"],
		draw: (rnd) =>
			around("mustard", "bacon", "honey", "rosemary") +
			dot(X + 5, Y + 10, 0, INK) +
			r(X - 130, Y - 82, 270, 186, 26, INK).replace("/>", ' opacity=".2" stroke="none"/>') +
			r(X - 136, Y - 94, 272, 186, 26, "#c1463a") +
			r(X - 122, Y - 80, 244, 158, 18, "#e3b04a") +
			[
				[-66, -34, -12],
				[58, -36, 10],
				[-56, 38, 8],
				[64, 36, -10],
			]
				.map(([x = 0, y = 0, turn = 0]) =>
					at(
						X + x,
						Y + y,
						turn,
						1.05,
						s("M-46-2c0-20 20-30 44-28 26 0 46 10 46 28s-20 30-46 30-44-10-44-30z", "#d08c44") +
							[-28, -4, 20]
								.map(
									(k) =>
										s(`M${k}-29c-8 18 8 38 0 57l16-1c8-18-7-38 1-55z`, "#b8452f") +
										l(`M${k + 8}-28c-7 18 8 37 1 55`, "#f6cdb4", 4),
								)
								.join("") +
							shine("M-34-10c2-5 6-8 10-9", 3.5),
					),
				)
				.join("") +
			sprig(X - 2, Y + 2, 70, 0.9) +
			dust(INK, rnd, 20, 3),
	},
	lemon_chicken_scaloppine: {
		table: [BLUE, LIGHT, "dots"],
		draw: (rnd) =>
			around("lemon", "parsley", "butter", "white_wine") +
			plate(W, "#f6eedd", "#e0b52c") +
			sauce("#f3dc86", rnd, 92) +
			cutlet("#e5b266", "#b87b33")(X - 34, Y - 28, -20) +
			cutlet("#e9ba70", "#b87b33")(X + 34, Y - 4, 24) +
			cutlet("#e5b266", "#b87b33")(X - 16, Y + 40, -4) +
			[
				[-10, -30],
				[44, 34],
				[-48, 22],
			]
				.map(([x = 0, y = 0]) => wheel(X + x, Y + y, 21, "#efc73a", "#fbeb9c", "#efc73a"))
				.join("") +
			dust("#4f8a3f", rnd, 60, 5),
	},
	meatballs_in_tomato_sauce: {
		table: [OCHRE, LIGHT, "gingham"],
		draw: (rnd) =>
			around("ground_beef", "tomato_passata", "basil", "parmesan") +
			dot(X + 5, Y + 9, R - 2, INK, 0.2) +
			s(`M${X + 104} ${Y - 14}h70a14 14 0 0 1 0 28h-70z`, "#57534d") +
			c(X, Y, R - 4, "#57534d") +
			c(X, Y, R - 18, "#c9432e") +
			shade(blob(X + 6, Y + 8, 88, 84, rnd, 0.04), 0.1) +
			[
				[-44, -44],
				[8, -56],
				[56, -26],
				[-66, 8],
				[-12, -4],
				[40, 24],
				[-34, 52],
				[16, 66],
				[74, 46],
			]
				.map(
					([x = 0, y = 0]) =>
						c(X + x * 0.95, Y + y * 0.95, 23, "#94553a") +
						shade(
							`M${n(X + x * 0.95 + 10)} ${n(Y + y * 0.95 - 20)}a23 23 0 0 1-22 40c18 4 34-16 22-40z`,
							0.2,
						) +
						l(`M${n(X + x * 0.95 - 13)} ${n(Y + y * 0.95 - 6)}c3-8 9-11 16-10`, "#e0654a", 6),
				)
				.join("") +
			grated("#fffaf0", rnd, 40, 66) +
			leaf()(X - 20, Y - 26, -30) +
			leaf("#69a34f")(X + 2, Y - 34, 30) +
			leaf()(X + 42, Y + 54, 10),
	},
	pork_loin_white_wine: {
		table: [PLUM, LIGHT, "stripes"],
		draw: (rnd) =>
			around("white_wine", "garlic", "rosemary", "pork_loin") +
			plate() +
			sauce("#e6cf94", rnd, 92) +
			[
				[-44, -14, -24],
				[-12, 0, -8],
				[22, 8, 8],
				[54, 22, 22],
			]
				.map(([x = 0, y = 0, turn = 0]) =>
					at(
						X + x,
						Y + y,
						turn,
						1,
						e(0, 0, 32, 48, "#b87b4a") +
							e(0, 0, 26, 41, "#f0cdb4") +
							l("M-10-18c8 8 12 20 8 34M4-22c6 10 8 18 6 26", "#d69a7c", 2.5),
					),
				)
				.join("") +
			sprig(X + 4, Y - 6, -52, 1.1) +
			spread(
				(x, y, turn) => at(x, y, turn, 1, s("M-10 3c0-9 12-11 19-6-2 8-12 12-19 6z", "#f7ecd2")),
				rnd,
				6,
				50,
				80,
			) +
			dust(INK, rnd, 24, 3),
	},
	wrap_tomato_feta_onion: {
		table: [TEAL, LIGHT, "gingham"],
		draw: (rnd) =>
			around("feta", "red_onion", "cherry_tomatoes", "lettuce") +
			board() +
			[
				[-6, -36, -7],
				[8, 34, 5],
			]
				.map(([x = 0, y = 0, turn = 0]) =>
					wrap(
						X + x,
						Y + y,
						turn,
						f("M68-14c10-6 18 2 15 12s-14 6-16 0z", "#8dba55") +
							dot(74, 10, 7, "#d2452f") +
							dot(80, -6, 5, "#fffdf5") +
							dot(72, -2, 4.5, "#fffdf5") +
							l("M69 16c5 4 10 2 13-3", "#9d3f63", 3),
					),
				)
				.join("") +
			half(X - 118, Y + 74, 20) +
			half(X - 94, Y + 82, 80) +
			cube("#fffdf5", "#e8dfca")(X + 118, Y - 4, 20) +
			dust("#fffdf5", rnd, 0, 5),
	},
	wrap_tomato_yogurt_chicken: {
		table: [ROSE, LIGHT, "stripes"],
		draw: () =>
			around("chicken_breast", "greek_yogurt", "lettuce", "paprika") +
			board("#d3a565") +
			[
				[-6, -36, -7],
				[8, 34, 5],
			]
				.map(([x = 0, y = 0, turn = 0]) =>
					wrap(
						X + x,
						Y + y,
						turn,
						f("M68-16c12-6 18 2 15 12s-14 6-16 0z", "#8dba55") +
							f("M68 2l14-5 3 9-13 6z", "#d99a5a") +
							dot(74, 15, 6, "#d2452f") +
							l("M69-4c4 3 8 3 13 0", "#fffdf5", 4),
					),
				)
				.join("") +
			wheel(X - 112, Y + 76, 17, "#efc73a", "#fbeb9c", "#efc73a") +
			half(X + 116, Y - 4, 40),
	},

	fennel_orange_salad: {
		table: [BLUE, LIGHT, "stripes"],
		draw: (rnd) =>
			around("fennel", "orange", "olives", "red_onion") +
			plate(W, "#f6eedd", "#e0762f") +
			spread(
				(x, y, turn) =>
					at(
						x,
						y,
						turn,
						1,
						s(
							"M-26 8c0-20 14-26 26-26s26 8 26 26c-6-6-10-14-14-14s-4 14-12 14-8-14-12-14-8 8-14 14z",
							"#eff3da",
						) + l("M-14 0c6-8 20-10 28 0", "#b5cc92", 2),
					),
				rnd,
				12,
				36,
				72,
			) +
			scatter(X, Y, 64, 7, 44, rnd)
				.map(([x, y]) => wheel(x, y, 23, "#e07f2c", "#f7ab4e", "#fbd9a0"))
				.join("") +
			spread(ring("#a9507a", "#f3d3e0"), rnd, 8, 38, 72) +
			spread(olive(), rnd, 9, 36, 74) +
			dust("#6f9a48", rnd, 26, 4),
	},
	rocket_pear_parmesan_salad: {
		table: [CLAY, LIGHT, "tiles"],
		draw: (rnd) =>
			around("pear", "parmesan", "walnuts", "rocket") +
			plate() +
			spread(
				(x, y, turn, i) =>
					at(
						x,
						y,
						turn,
						1,
						s(
							"M-34 0c8-2 8-10 16-8 2-8 10-8 12-2 6-8 16-8 18-1 10-4 20 4 22 11-2 8-12 14-22 10-2 8-12 8-18 0-2 6-10 6-12-2-8 2-8-6-16-8z",
							i % 3 ? "#5f9a48" : "#4a8238",
						) + l("M-30 0h56", "#c4dc9a", 2),
					),
				rnd,
				22,
				26,
				76,
			) +
			spread(
				(x, y, turn) =>
					at(
						x,
						y,
						turn,
						1,
						s(
							"M-32 4c4-14 20-10 28-14 12-6 30-2 34 8 4 12-12 18-26 14-12-2-30 4-36-8z",
							"#f3eebc",
						) +
							l("M-28 8c10 6 24 0 34 3 10 2 22-2 24-10", "#a9b34a", 3) +
							dot(12, 2, 2, "#7a4a2a") +
							dot(17, -2, 2, "#7a4a2a"),
					),
				rnd,
				6,
				50,
				60,
			) +
			spread(shaving(), rnd, 7, 40, 66) +
			spread(kernel, rnd, 7, 40, 70),
	},
	panzanella: {
		table: [SAGE, LIGHT, "dots"],
		draw: (rnd) =>
			around("rustic_bread", "tomato", "cucumber", "basil") +
			bowl("#e8b04a", "#f3e3c3") +
			spread(
				(x, y, turn) =>
					at(
						x,
						y,
						turn,
						1,
						s(blob(0, 0, 21, 18, rnd, 0.14), "#e3b06a") +
							f(blob(-2, -2, 14, 11, rnd, 0.14), "#f6e2b8") +
							l("M-6-3h1M2 2h1M5-5h1", "#c08a48", 3),
					),
				rnd,
				13,
				40,
				78,
			) +
			spread(
				(x, y, turn) =>
					at(
						x,
						y,
						turn,
						1,
						s("M-17 8c-2-14 8-20 18-18 10 0 16 10 14 18-8 8-24 8-32 0z", "#d2452f") +
							f("M-9 5c0-8 6-10 10-9 6 0 9 5 8 9-5 4-13 4-18 0z", "#f08c6c"),
					),
				rnd,
				11,
				40,
				78,
			) +
			spread(
				(x, y) =>
					c(x, y, 14, "#4d7f3b") +
					dot(x, y, 11, "#dbe8b4") +
					l(
						`M${n(x - 4)} ${n(y - 2)}h1M${n(x + 3)} ${n(y - 3)}h1M${n(x)} ${n(y + 4)}h1`,
						"#9cb878",
						2.5,
					),
				rnd,
				9,
				40,
				78,
			) +
			spread(ring("#a9507a", "#f3d3e0"), rnd, 7, 40, 74) +
			spread(leaf(), rnd, 7, 40, 74),
	},

	grilled_zucchini_mint: {
		table: [OCHRE, LIGHT, "gingham"],
		draw: (rnd) =>
			around("zucchini", "mint", "lemon", "garlic") +
			plate("#7fa39a", "#eef0e2") +
			[-56, -28, 0, 28, 56]
				.map((y, i) =>
					at(
						X + (i % 2 ? 8 : -6),
						Y + y * 0.98,
						-6 + i * 3,
						1,
						s(
							`M${-72 + Math.abs(y) * 0.45}-14h${144 - Math.abs(y) * 0.9}c12 4 12 24 0 28H${-72 + Math.abs(y) * 0.45}c-12-4-12-24 0-28z`,
							"#5a8c42",
						) +
							f(
								`M${-66 + Math.abs(y) * 0.45}-10h${132 - Math.abs(y) * 0.9}c8 4 8 16 0 20H${-66 + Math.abs(y) * 0.45}c-8-4-8-16 0-20z`,
								"#dde7ae",
							) +
							l([-40, -18, 4, 26].map((x) => `M${x}-10l9 20`).join(""), "#6b4a2c", 5),
					),
				)
				.join("") +
			spread(leaf("#4e9470"), rnd, 9, 36, 66) +
			spread((x, y) => dot(x, y, 4, "#f7ecd2"), rnd, 10, 26, 66) +
			oil(X - 78, Y + 30, 7) +
			oil(X + 80, Y - 20, 6),
	},
	peperonata: {
		table: [TEAL, LIGHT, "stripes"],
		draw: (rnd) =>
			around("bell_pepper", "onion", "basil", "peeled_tomatoes") +
			bowl("#f3ead7", "#e0925a") +
			s(blob(X, Y, 98, 96, rnd, 0.03), "#d8663c") +
			spread(
				(x, y, turn, i) => {
					const color = ["#d8392a", "#efb52c", "#e07a2a"][i % 3] ?? W;
					return at(
						x,
						y,
						turn,
						1,
						l("M-26 6c10-20 38-22 52-2", INK, 15) +
							l("M-26 6c10-20 38-22 52-2", color, 10.5) +
							l("M-20 1c10-12 28-14 40-3", "#fff", 2).replace("/>", ' opacity=".5"/>'),
					);
				},
				rnd,
				28,
				27,
				76,
			) +
			spread(ring("#f3dcb0", "#c99a5a"), rnd, 7, 42, 72) +
			leaf()(X - 8, Y - 4, -30) +
			leaf("#69a34f")(X + 16, Y + 6, 20) +
			leaf()(X + 2, Y + 20, 80),
	},
	roast_potatoes_rosemary: {
		table: [LINEN, LIGHT, "gingham"],
		draw: (rnd) =>
			around("potato", "rosemary", "garlic", "olive_oil") +
			r(X - 134, Y - 84, 280, 190, 14, INK).replace("/>", ' opacity=".2" stroke="none"/>') +
			r(X - 140, Y - 96, 280, 190, 14, "#8f9698") +
			r(X - 126, Y - 82, 252, 162, 8, "#6d7476") +
			scatter(X, Y, 118, 30, 33, rnd, 0.6)
				.map(([x, y]) =>
					at(
						x,
						y,
						rnd() * 360,
						1,
						s("M-18 4c-2-12 6-18 16-16 12-2 20 6 18 14-4 12-30 14-34 2z", "#e8b04a") +
							f("M-12 2c0-8 6-10 12-9 8 0 12 4 10 8-4 6-18 8-22 1z", "#f7d98a") +
							l("M-14 7c8 5 20 4 27-3", "#b06a24", 3.5),
					),
				)
				.join("") +
			sprig(X - 58, Y - 20, 24) +
			sprig(X + 54, Y + 20, -30) +
			sprig(X + 40, Y - 50, 10, 0.8) +
			spread(
				(x, y, turn) => at(x, y, turn, 1, s("M-9 3c0-8 11-10 17-5-2 7-11 10-17 5z", "#f7ecd2")),
				rnd,
				5,
				56,
				66,
			),
	},
	sauteed_spinach: {
		table: [ROSE, LIGHT, "tiles"],
		draw: (rnd) =>
			around("spinach", "garlic", "lemon", "chili_flakes") +
			plate(W, "#f6eedd", "#4f8a3f") +
			s(blob(X, Y, 88, 82, rnd, 0.1), "#2f6334") +
			spread(
				(x, y, turn, i) =>
					at(
						x,
						y,
						turn,
						1,
						s(
							"M-30 2c4-18 20-14 28-18 14-4 32 4 32 14-2 14-18 10-26 16-12 6-34 2-34-12z",
							["#3f7a3a", "#4f8f43", "#356b34"][i % 3] ?? W,
						) + l("M-24 2c14-6 30-6 46-4M-6 0c2-6 6-9 10-11", "#9cc37a", 2),
					),
				rnd,
				24,
				24,
				68,
			) +
			spread(
				(x, y, turn) => at(x, y, turn, 1, s("M-10 3c0-9 12-11 19-6-2 8-12 12-19 6z", "#f3dfae")),
				rnd,
				9,
				38,
				64,
			) +
			spread(
				(x, y, turn) => at(x, y, turn, 1, l("M-5 0c3-4 6-4 10 0", "#d8392a", 4.5)),
				rnd,
				10,
				30,
				68,
			) +
			wheel(X + 66, Y + 48, 20, "#efc73a", "#fbeb9c", "#efc73a"),
	},

	guacamole: {
		table: [CLAY, LIGHT, "stripes"],
		draw: (rnd) =>
			around("avocado", "lime", "red_onion", "cilantro") +
			dot(X + 6, Y + 10, R, INK, 0.2) +
			[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
				.map((i) => {
					const a = (i / 11) * Math.PI * 2;
					return chip(X + Math.cos(a) * 104, Y + Math.sin(a) * 100, (a * 180) / Math.PI + 90);
				})
				.join("") +
			c(X, Y, 88, "#57534d") +
			c(X, Y, 76, "#8fae3c") +
			l(`M${X - 48} ${Y + 4}c4-42 84-50 92-6 4 38-64 46-68 12`, "#b9d064", 6) +
			spread(cube("#e8604a", "#c8372b"), rnd, 9, 32, 58) +
			spread(ring("#a9507a", "#f3d3e0"), rnd, 6, 36, 54) +
			dust("#3f7a3a", rnd, 34, 5, 62) +
			dust("#c8372b", rnd, 12, 4, 56),
	},
	hummus: {
		table: [TEAL, LIGHT, "dots"],
		draw: (rnd) =>
			around("chickpeas", "lemon", "tahini", "paprika") +
			bowl("#5d7f9a", "#ecd6a4") +
			dip("#ecd6a4", "#cfae6c", rnd) +
			dot(X, Y + 2, 26, "#c9a92e", 0.85) +
			shine(`M${X - 15} ${Y - 5}c2-6 6-9 11-10`, 3.5) +
			dust("#c8452b", rnd, 40, 4, 76) +
			[
				[-10, 8],
				[8, -4],
				[12, 14],
				[-60, -32],
				[58, 40],
			]
				.map(
					([x = 0, y = 0]) =>
						c(X + x, Y + y, 9, "#e3bd7c") + shine(`M${X + x - 4} ${Y + y - 1}c0-2 1-3 2-3`, 2),
				)
				.join("") +
			leaf()(X + 46, Y - 40, -30) +
			leaf("#69a34f")(X + 58, Y - 26, 30),
	},
	tzatziki: {
		table: [BLUE, LIGHT, "tiles"],
		draw: (rnd) =>
			around("cucumber", "garlic", "greek_yogurt", "mint") +
			bowl("#4f7e9a", "#fdfaf0") +
			dip("#fdfaf0", "#ddd6c2", rnd) +
			grated("#8fb163", rnd, 46, 74) +
			[
				[-52, -34],
				[-34, -52],
				[-60, -8],
			]
				.map(
					([x = 0, y = 0]) =>
						c(X + x, Y + y, 18, "#4d7f3b") +
						dot(X + x, Y + y, 14.5, "#dbe8b4") +
						l(
							`M${X + x - 5} ${Y + y - 2}h1M${X + x + 4} ${Y + y - 3}h1M${X + x} ${Y + y + 5}h1`,
							"#9cb878",
							3,
						),
				)
				.join("") +
			oil(X + 20, Y + 10, 15) +
			oil(X + 44, Y - 14, 7) +
			oil(X - 4, Y + 32, 6) +
			leaf("#4e9470")(X + 46, Y + 44, -30) +
			leaf("#74b58d")(X + 58, Y + 30, 40),
	},
	tomato_bruschetta: {
		table: [SAGE, LIGHT, "stripes"],
		draw: (rnd) =>
			around("tomato", "basil", "garlic", "rustic_bread") +
			board() +
			[
				[-86, -8, -8],
				[2, 8, 4],
				[90, -8, 10],
			]
				.map(([x = 0, y = 0, turn = 0]) =>
					breadSlice(
						X + x,
						Y + y,
						turn,
						scatter(0, -2, 24, 20, 13, rnd, 1.75)
							.map(([px, py]) => cube("#ee7258", "#cf3f2c")(px, py, rnd() * 360))
							.join("") +
							leaf()(4, -20, -30) +
							leaf("#69a34f")(-8, 14, 30) +
							`<path d="M-20-26h.5M14 28h.5M20-14h.5M-14 36h.5" stroke="#4c6b35" stroke-width="4"/>`,
					),
				)
				.join("") +
			oil(X - 108, Y + 72, 7) +
			oil(X + 30, Y + 82, 6),
	},
	prosciutto_breadsticks: {
		table: [PLUM, LIGHT, "gingham"],
		draw: () =>
			around("prosciutto", "breadsticks", "olives", "red_wine") +
			board("#d3a565") +
			[-66, -40, -14, 12, 38, 64]
				.map((y, i) =>
					at(
						X,
						Y + y,
						i % 2 ? 3 : -4,
						1,
						r(-124, -6.5, 248, 13, 6, "#dfae69") +
							l("M-104-2h4M-84 2h4M66-2h4M88 2h4M104-1h3", "#a5692b", 2.8) +
							[0, 1, 2, 3]
								.map(
									(k) =>
										s(
											`M${-58 + k * 26}-14c12-3 20 0 30 2 4 10-2 18-6 26-10 2-20 0-28-2 4-8 0-18 4-26z`,
											k % 2 ? "#e08a7a" : "#d9776a",
										) + l(`M${-50 + k * 26}-8c6 6 2 12 0 18`, "#fdeee2", 3.2),
								)
								.join(""),
					),
				)
				.join(""),
	},

	affogato: {
		table: [LINEN, LIGHT, "wood"],
		draw: (rnd) =>
			around("espresso", "vanilla_ice_cream", "espresso") +
			plate("#fffaf0", "#eadfc6") +
			s(`M${X + 74} ${Y - 16}h36a16 16 0 0 1 0 32h-36z`, "#5d7f9a") +
			c(X, Y, 80, "#5d7f9a") +
			c(X, Y, 68, "#5a3424") +
			s(blob(X, Y + 3, 60, 56, rnd, 0.1), "#a8713f") +
			c(X - 14, Y - 6, 33, "#fbecc0") +
			c(X + 22, Y + 8, 29, "#f8e3a4") +
			s(`M${X - 44} ${Y - 14}c10-26 50-26 60-4-8 14-14 2-22 12s-16-4-22 4-14 0-16-12z`, "#6b3f2a") +
			shine(`M${X - 34} ${Y - 18}c4-8 12-12 20-12`, 4, 0.5) +
			dust("#8a6433", rnd, 12, 2.6, 30),
	},
	panna_cotta: {
		table: [ROSE, LIGHT, "dots"],
		draw: (rnd) =>
			around("mixed_berries", "cream", "vanilla_extract", "mint") +
			plate(W, "#f6eedd", "#c65b7a") +
			s(blob(X, Y + 14, 82, 66, rnd, 0.12), "#a32c46") +
			shine(`M${X - 62} ${Y + 10}c4-16 12-24 22-30`, 4, 0.4) +
			e(X, Y + 12, 62, 54, "#eadcbe") +
			c(X, Y, 54, "#fffaf0") +
			`<circle cx="${X}" cy="${Y}" r="44" stroke="#e3d5b6" stroke-width="3"/>` +
			dust("#6a4a30", rnd, 16, 2, 42) +
			[
				[-16, -8, 13, "#c23a4b"],
				[12, -14, 12, "#4d5b94"],
				[0, 12, 14, "#6a3a78"],
				[24, 8, 11, "#c23a4b"],
				[-70, 34, 11, "#4d5b94"],
				[66, 42, 12, "#c23a4b"],
				[72, -22, 10, "#6a3a78"],
				[-28, 12, 10, "#4d5b94"],
			]
				.map(
					([x, y, size, fill]) =>
						c(X + Number(x), Y + Number(y), Number(size), String(fill)) +
						dot(X + Number(x) - 4, Y + Number(y) - 4, 3, "#fff", 0.6),
				)
				.join("") +
			leaf("#4e9470")(X - 4, Y - 26, -40) +
			leaf("#74b58d")(X + 16, Y - 30, 20),
	},
	ricotta_lemon_cake: {
		table: [SAGE, LIGHT, "dots"],
		draw: (rnd) =>
			around("lemon", "ricotta", "egg", "sugar") +
			plate("#8fb0bf", "#eef3f2") +
			c(X, Y, 92, "#c98a3a") +
			c(X, Y, 84, "#f0c768") +
			shade(blob(X + 6, Y + 8, 72, 70, rnd, 0.04), 0.06) +
			[
				[-42, -30],
				[0, -50],
				[42, -30],
				[-46, 22],
				[-4, -2],
			]
				.map(([x = 0, y = 0]) => wheel(X + x, Y + y, 19, "#efc73a", "#fbeb9c", "#efc73a"))
				.join("") +
			dust("#fffdf5", rnd, 90, 4.5, 80) +
			s(`M${X} ${Y}L${X + 92} ${Y + 20}A94 94 0 0 1 ${X + 30} ${Y + 89}z`, "#eef3f2") +
			l(`M${X} ${Y}L${X + 92} ${Y + 20}M${X} ${Y}L${X + 30} ${Y + 89}`) +
			at(
				X + 14,
				Y + 14,
				0,
				1,
				s("M0 0L88 20A92 92 0 0 1 30 84z", "#f3d27c") +
					s("M0 0L30 84l2 10L-1 9z", "#fbeebf") +
					l("M8 22h1M16 46h1M22 66h1", "#d3a550", 3.5) +
					`<path d="M34 24h.5M52 34h.5M40 50h.5M60 50h.5M46 66h.5M26 30h.5" stroke="#fffdf5" stroke-width="5"/>`,
			),
	},
	tiramisu: {
		table: [CLAY, LIGHT, "dots"],
		draw: (rnd) =>
			around("espresso", "ladyfingers", "mascarpone", "cocoa_powder") +
			plate() +
			dust("#7a4a30", rnd, 60, 3.6, 92) +
			shade(`M${X - 82} ${Y + 58}h170l-10 14h-160z`, 0.18) +
			at(
				X,
				Y + 4,
				-4,
				1,
				tiramisuLayers(38, "#d9a35c", 24) +
					l("M-62 50h1M-38 46h1M-10 52h1M18 47h1M44 51h1M64 47h1", "#8f5a2c", 4) +
					f("M-80 50c40 8 120 8 160 0v8a4 4 0 0 1-4 4H-76a4 4 0 0 1-4-4z", "#5a3424", 0.6) +
					tiramisuLayers(16, "#fdf3da", 22) +
					tiramisuLayers(-8, "#d9a35c", 24) +
					l("M-62 4h1M-38 0h1M-10 6h1M18 1h1M44 5h1M64 1h1", "#8f5a2c", 4) +
					f("M-80 4c40 8 120 8 160 0v12H-80z", "#5a3424", 0.6) +
					s(
						"M-86-14c0-22 14-26 30-22 14-10 34-8 42 0 12-10 36-8 44 1 14-6 34-2 44 4 12 2 12 24 8 26-30 5-168 5-168-9z",
						"#fdf3da",
					) +
					s(
						"M-84-24c6-14 18-14 28-12 14-10 34-8 42 0 12-10 36-8 44 1 14-6 34-2 44 4 6 2 8 6 9 11-24 6-60-2-86 2s-60 2-81-6z",
						"#6b4028",
					) +
					`<path d="M-60-28h.5M-34-32h.5M-8-28h.5M20-32h.5M46-26h.5M66-22h.5M-46-22h.5M6-22h.5M34-20h.5" stroke="#a2704a" stroke-width="4"/>`,
			) +
			leaf("#4e9470")(X + 4, Y - 42, -20) +
			leaf("#74b58d")(X - 14, Y - 38, 200),
	},
};

export function drawDish(id: string): string {
	const dish = DISHES[id];
	if (!dish) throw new Error(`No drawing for ${id}`);
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">${table(...dish.table)}${inked(2.6, dish.draw(seeded(id)))}</svg>\n`;
}
