/**
 * Kitchen tools from the side, each standing on the bottom of a box of 96 × 96. Food is drawn
 * first and the tool over it, so that it peeks out (src/ui/StepScene.tsx).
 */
import type { SceneTool } from "../../src/lib/scene";
import { at, c, dot, e, f, INK, l, r, s } from "./draw";

const shade = (d: string) => f(d, INK, 0.16);
const shine = (d: string, width = 3) =>
	`<path d="${d}" stroke="#fff" stroke-width="${width}" opacity=".6"/>`;
const [BLUE, RED, STEEL, CREAM, IRON, WOOD] = [
	"#5d7f9a",
	"#c1463a",
	"#cfd0c9",
	"#fffaf0",
	"#57534d",
	"#d3a565",
];

export const TOOLS: Record<SceneTool, string> = {
	pot:
		l("M14 62H5v8h9M82 62h9v8h-9", INK, 4) +
		s("M13 54h70v28c0 6-4 9-9 9H22c-5 0-9-3-9-9z", BLUE) +
		shade("M70 54h13v28c0 6-4 9-9 9h-9c4-8 6-22 5-37z") +
		shine("M22 63v14") +
		r(9, 50, 78, 7, 3.5, "#7ba0b8"),
	saucepan:
		s("M66 60l26-6a3.5 3.5 0 0 1 2 6l-27 7z", WOOD) +
		s("M10 56h58v27c0 5-3 8-8 8H18c-5 0-8-3-8-8z", STEEL) +
		shade("M56 56h12v27c0 5-3 8-8 8h-8c3-8 5-22 4-35z") +
		shine("M19 64v13") +
		r(6, 52, 66, 6, 3, "#e6e6df"),
	pan:
		s("M66 68l26-9a4 4 0 0 1 2.5 7L68 77z", WOOD) +
		s("M4 66h70c-1 14-7 24-15 24H19C11 90 5 80 4 66z", IRON) +
		shade("M60 66h14c-1 14-7 24-15 24h-9c6-5 10-14 10-24z") +
		shine("M12 73c1 4 3 8 5 10") +
		r(1, 62, 76, 6, 3, "#77726a"),
	griddle:
		s("M72 71l20-7a4 4 0 0 1 2.5 7L74 79z", WOOD) +
		s("M4 70h72l-4 20H8z", IRON) +
		l("M15 76l1 9M26 76l1 9M37 76v9M48 76v9M59 76l-1 9", "#8b867d", 2.6) +
		r(1, 66, 78, 6, 3, "#77726a"),
	bowl:
		s("M10 54h76c0 21-12 34-28 34H38C22 88 10 75 10 54z", "#e8b04a") +
		shade("M72 54h14c0 21-12 34-28 34H47c14-3 25-14 25-34z") +
		l("M13 66c22 6 48 6 70 0", CREAM, 3.5) +
		shine("M19 60c1 6 3 11 7 15") +
		r(6, 50, 84, 7, 3.5, "#f3c869") +
		r(36, 87, 24, 5, 2, "#d99a2b"),
	baking_dish:
		s("M12 70H3v8h10M84 70h9v8H83", RED) +
		s("M9 66h78l-5 25H14z", RED) +
		shade("M74 66h13l-5 25H66z") +
		l("M14 76h68", CREAM, 2.5) +
		r(6, 62, 84, 6, 3, "#d9695a"),
	cake_tin:
		s("M13 60h70v31H13z", STEEL) +
		shade("M70 60h13v31H66z") +
		shine("M22 67v16") +
		r(10, 56, 76, 6, 3, "#e6e6df") +
		s("M66 66h9v12h-9z", "#b9bdb8"),
	baking_tray:
		s("M6 76h84l-6 14H12z", STEEL) + shade("M78 76h12l-6 14H70z") + r(2, 72, 92, 6, 3, "#e6e6df"),
	blender:
		s("M28 14h42l-6 48H34z", "#d6eaf1") +
		s("M31 36c6-4 12 3 18 0s12-3 18 0l-3 26H34z", "#8dba55") +
		l("M70 22h12v24l-15 5", INK, 4) +
		l("M44 58l5-5 5 5") +
		r(26, 7, 46, 8, 3, RED) +
		s("M30 62h38l6 29H24z", RED) +
		c(49, 77, 6, CREAM) +
		l("M49 77v-4") +
		shine("M36 22l2 10"),
	mixer:
		l("M80 6L62 40", INK, 8) +
		l("M80 6L62 40", STEEL, 4) +
		`<g stroke-width="2"><path d="M63 38c-14 4-22 18-20 27 8-1 20-11 23-25z" fill="none"/><path d="M63 38c-7 6-12 16-12 23M65 40c-3 8-8 16-14 21"/></g>` +
		s("M10 58h76c0 19-12 31-28 31H38C22 89 10 77 10 58z", "#8fb0bf") +
		shade("M72 58h14c0 19-12 31-28 31H47c14-3 25-13 25-31z") +
		shine("M19 64c1 5 3 10 7 14") +
		r(6, 54, 84, 7, 3.5, "#b5cfda") +
		r(36, 88, 24, 4, 2, "#6d93a5"),
	board:
		r(3, 80, 90, 11, 4, WOOD) +
		f("M7 87h82v0a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3z", INK, 0.18) +
		l("M14 84h20M42 84h12", "#a87b3e", 1.8) +
		dot(84, 85.5, 1.8, INK) +
		at(
			70,
			79,
			-4,
			1,
			s("M-10 0L-10-38c8 4 13 16 12 38z", "#dfe4e4") +
				l("M-6-4v-24", "#fff", 2) +
				s("M-10-38h-1c-3-7-3-14-1-22 4-2 8 0 8 3 0 7-1 13-1 21z", "#7a4a2a") +
				dot(-8, -53, 1.2, CREAM) +
				dot(-7.5, -45, 1.2, CREAM),
		),
	grater:
		r(3, 84, 90, 7, 3, WOOD) +
		s("M52 24h24l9 60H43z", STEEL) +
		shade("M69 24h7l9 60H72z") +
		l("M56 24V17c0-7 16-7 16 0v7", INK, 4) +
		[34, 44, 54, 64, 74]
			.map((y, i) =>
				[57, 64, 71].map((x) => l(`M${x + (i % 2) * 2 - 2} ${y}c1 2 3 2 4 0`, INK, 1.8)).join(""),
			)
			.join("") +
		f("M30 84c2-6 5-4 7-7 3 3 6 2 8 7z", "#f2d791") +
		l("M30 83l5-4M37 83l2-6M42 83l-1-4", "#c79f4c", 1.6),
	plate:
		s("M4 76h88c-4 9-14 13-24 13H28C18 89 8 85 4 76z", CREAM) +
		shade("M78 76h14c-4 9-14 13-24 13H56c10-2 18-6 22-13z") +
		l("M14 82c20 4 48 4 68 0", BLUE, 2.5) +
		r(30, 88, 36, 4, 2, "#e6dcc6"),
	oven:
		r(8, 10, 80, 80, 6, RED) +
		shade("M76 10h6a6 6 0 0 1 6 6v68a6 6 0 0 1-6 6h-6z") +
		r(14, 16, 68, 12, 3, CREAM) +
		[24, 38, 58, 72].map((x) => c(x, 22, 3, IRON)).join("") +
		r(17, 40, 62, 40, 4, "#4a2e25") +
		f("M20 43h56v34H20z", "#f0a63c", 0.55) +
		l("M22 34h52", STEEL, 4) +
		l("M20 71h56", "#e6b878", 2) +
		s("M30 58h36l-3 12H33z", CREAM) +
		s("M31 58c3-7 9-5 17-6s13 0 17 6z", "#d99a4a") +
		r(16, 90, 10, 4, 1, IRON) +
		r(70, 90, 10, 4, 1, IRON),
	fridge:
		r(20, 6, 56, 84, 7, "#a9cfd6") +
		shade("M64 6h5a7 7 0 0 1 7 7v70a7 7 0 0 1-7 7h-5z") +
		l("M20 36h56") +
		l("M29 18v10M29 46v18", INK, 5) +
		l("M29 18v10M29 46v18", CREAM, 2) +
		l("M52 52v24M42 58l20 12M62 58L42 70", CREAM, 3.5) +
		r(27, 90, 8, 4, 1, IRON) +
		r(61, 90, 8, 4, 1, IRON),
	clock:
		c(48, 54, 36, RED) +
		c(48, 54, 28, CREAM) +
		r(40, 5, 16, 8, 3, STEEL) +
		l("M48 13v5", INK, 5) +
		f("M48 54V29a25 25 0 0 1 21.6 37.500z", "#e8b04a", 0.6) +
		l("M48 30v3M72 54h-3M48 78v-3M24 54h3", INK, 3) +
		l("M48 54V37M48 54l12 7", INK, 3.5) +
		e(48, 54, 3, 3, INK),
};
