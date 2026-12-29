import { describe, expect, it } from "vitest";
import { type CookingWish, describeCooking, planCooking } from "./cookingTools";
import { applyEdit, editSchema, type Shared } from "./edits";
import { fixtureData, recipeFile, testId } from "./fixtures";
import { formatSpokenTime } from "./format";
import { EMPTY_PLAN, type Plan } from "./plan";

const TODAY = "2026-12-29";
const MIN = 60_000;
const NOW = 1_000 * MIN;
const data = fixtureData([
	recipeFile(
		"soup",
		2,
		[
			{ ingredient: "onion", amount: 2, note: "chopped" },
			{ ingredient: "milk", amount: 400, unit: "ml" },
		],
		{
			steps: [
				{ text: "Fry.", uses: [{ ingredient: "onion" }], tools: ["pot"], time: { minutes: 5 } },
				{
					text: "Pour it in and simmer.",
					preparation: "Broth",
					uses: [{ ingredient: "milk", share: 0.5 }],
					time: { minutes: 20, max_minutes: 25, hands_off: true, timer: "Soup" },
					until: "it is thick",
				},
				"Serve.",
			],
		},
	),
	recipeFile("cake", 4, [{ ingredient: "egg", amount: 3 }]),
]);
const plan: Plan = {
	...EMPTY_PLAN,
	dates: {
		[TODAY]: [
			{ id: "m", recipe: "soup", servings: 4, changes: [{ kind: "skip", key: "onion" }] },
			{ id: "x", item: { kind: "custom", name: "Bread", quantity: null } },
		],
	},
};

/** A household, and what the tools say to it. */
function kitchen(plan: Plan = EMPTY_PLAN) {
	let shared: Shared = { plan, ticks: {}, purchases: [] };
	const at = { today: TODAY, now: NOW, data };
	return {
		at,
		ask: (wish: CookingWish) => {
			const { edits, ...answer } = planCooking(wish, shared, at, testId);
			for (const edit of edits) expect(editSchema.safeParse(edit).success).toBe(true);
			shared = edits.reduce(applyEdit, shared);
			return { ...answer, edits: edits.length };
		},
		see: (whole = false) => describeCooking(shared, at, whole).text,
		cooking: () => shared.cooking,
	};
}

describe("cooking with an AI app", () => {
	it("starts a planned meal with its servings and changes, also by its recipe", () => {
		for (const wish of [{ meal: "m" }, { recipe: "Soup" }]) {
			const k = kitchen(plan);
			const { text } = k.ask({ do: "start", ...wish });
			expect(k.cooking()).toMatchObject({ recipe: "soup", meal: "m", servings: 4, step: 0 });
			expect(text).toBe(
				[
					"Started. It has the changes of the planned meal.\n",
					"SOUP, serves 4. 0 of 3 done.\n",
					"Not started yet: getting everything out.",
					"Have ready: pot",
					"- Milk 800 ml",
					"Left out: Onion\n",
					"No timers.\n",
					"Can be started first: step 1, Fry\n",
					"Later:",
					"- step 2, Pour it. Waits for: Fry",
					"- step 3, Serve. Waits for: Pour it",
				].join("\n"),
			);
		}
	});

	it("starts nothing twice, and another dish only when told to", () => {
		const k = kitchen();
		k.ask({ do: "start", recipe: "soup" });
		k.ask({ do: "mark", step: 1, done: true });
		expect(k.ask({ do: "start", recipe: "soup", replace: true })).toMatchObject({ edits: 0 });
		const other = k.ask({ do: "start", recipe: "cake" });
		expect(other).toMatchObject({ edits: 0, failed: true });
		expect(other.text).toContain("SOUP, serves 2, is being cooked");
		k.ask({ do: "start", recipe: "cake", replace: true });
		expect(k.cooking()).toMatchObject({ recipe: "cake", servings: 4, step: 0 });
	});

	it("says what it can't start", () => {
		const k = kitchen(plan);
		for (const wish of [{}, { meal: "gone" }, { meal: "x" }, { recipe: "stew" }])
			expect(k.ask({ do: "start", ...wish })).toMatchObject({ edits: 0, failed: true });
	});

	it("marks a step, and gives what can be done now to read out, with its amounts", () => {
		const k = kitchen();
		k.ask({ do: "start", recipe: "soup", servings: 4 });
		expect(k.ask({ do: "mark", step: 0, done: true }).text).toContain(
			"Now, in any order:\n\nStep 1 of 3. Fry.\nUses Onion, chopped: 4",
		);
		expect(k.ask({ do: "mark", step: 0, done: true })).toMatchObject({ edits: 0 });
		expect(k.ask({ do: "mark", step: 1, done: true }).text).toBe(
			[
				"Done: step 1, Fry.\n",
				"SOUP, serves 4. 1 of 3 done.\n",
				"No timers.\n",
				"Now, in any order:\n",
				"Step 2 of 3 · Broth. Pour it in and simmer.",
				"Until it is thick.",
				"Uses Milk: 400 ml",
				"20–25 min\n",
				"Later:",
				"- step 3, Serve. Waits for: Pour it",
			].join("\n"),
		);
		expect(k.ask({ do: "mark", step: 1, done: true })).toMatchObject({ edits: 0 });
		expect(k.ask({ do: "mark", step: 4, done: true })).toMatchObject({ edits: 0, failed: true });
		const early = k.ask({ do: "mark", step: 3, done: true });
		expect(early).toMatchObject({ edits: 0, failed: true });
		expect(early.text).toContain("Waits for: Pour it");
		expect(k.see(true)).toContain("Step 1 of 3. Fry.\nUses Onion, chopped: 4\n5 min · pot\nDone.");
		k.ask({ do: "mark", step: 2, done: true });
		expect(k.ask({ do: "mark", step: 3, done: true }).text).toContain("Every step is done.");
		expect(k.ask({ do: "mark", step: 1, done: false }).text).toContain("Not done after all");
		expect(k.cooking()).toMatchObject({ step: 1 });
		expect(k.cooking()?.ahead).toBeUndefined();
	});

	it("starts the step's own timer, changes it, and stops it", () => {
		const k = kitchen();
		k.ask({ do: "start", recipe: "soup" });
		// Straight away: then everything is out.
		expect(k.ask({ do: "setTimer" }).text).toBe("Started: Fry. Timers: Fry, 5 min left");
		expect(k.cooking()).toMatchObject({ step: 1 });
		k.ask({ do: "mark", step: 1, done: true });
		expect(k.cooking()?.timers).toEqual([]);
		expect(k.ask({ do: "setTimer", name: "pour it" }).text).toBe(
			"Started: Soup. Timers: Soup, 20 min left",
		);
		expect(k.ask({ do: "setTimer", name: "Step 2" }).text).toContain("Already running.");
		expect(k.ask({ do: "setTimer" })).toMatchObject({ edits: 0, failed: true });
		k.at.now += 5 * MIN;
		expect(k.ask({ do: "setTimer", minutes: 17.5 }).text).toBe(
			"Changed: Soup. Timers: Soup, 17 min 30 s left",
		);
		expect(k.ask({ do: "setTimer", name: "Pasta" })).toMatchObject({ edits: 0, failed: true });
		k.ask({ do: "setTimer", name: "Pasta", minutes: 5 });
		k.at.now += 6 * MIN;
		expect(k.see()).toContain("Timers: Soup, 11 min 30 s left; Pasta is done, 1 min ago");
		expect(k.see()).toContain('Going on, with the timer "Soup".');
		expect(k.ask({ do: "stopTimer", name: "STEP 2" }).text).toContain("Stopped: Soup.");
		expect(k.ask({ do: "stopTimer", name: "Step 2" })).toMatchObject({ edits: 0 });
	});

	it("starts no timer of a step that can't be done yet, or is done", () => {
		const k = kitchen();
		k.ask({ do: "start", recipe: "soup" });
		const early = k.ask({ do: "setTimer", name: "Soup" });
		expect(early).toMatchObject({ edits: 0, failed: true });
		expect(early.text).toContain("step 2, Pour it, can't be done yet. Waits for: Fry");
		k.ask({ do: "mark", step: 1, done: true });
		expect(k.ask({ do: "setTimer", name: "step 1" })).toMatchObject({ edits: 0, failed: true });
	});

	it("finishes, and then nothing is being cooked", () => {
		const k = kitchen();
		expect(k.see()).toContain("Nothing is being cooked");
		expect(k.ask({ do: "mark", step: 1, done: true })).toMatchObject({ edits: 0, failed: true });
		k.ask({ do: "start", recipe: "soup" });
		expect(k.ask({ do: "finish" }).text).toContain("Finished: SOUP");
		expect(k.cooking()).toBeUndefined();
		expect(k.ask({ do: "finish" })).toMatchObject({ edits: 0 });
	});

	it("takes no notice of what was forgotten", () => {
		const k = kitchen();
		k.ask({ do: "start", recipe: "soup" });
		k.at.today = "2026-12-31";
		expect(k.see()).toContain("Nothing is being cooked");
		expect(k.ask({ do: "start", recipe: "cake" }).failed).toBeUndefined();
	});

	it("says times as they are spoken", () => {
		expect([0, 220_000, 120_000, 80 * MIN, 60 * MIN].map(formatSpokenTime)).toEqual([
			"0 s",
			"3 min 40 s",
			"2 min",
			"1 h 20 min",
			"1 h",
		]);
	});
});
