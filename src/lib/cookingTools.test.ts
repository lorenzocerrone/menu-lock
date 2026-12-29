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
					"SOUP, serves 4\n",
					"Not at the first step yet: getting everything out.",
					"Have ready: pot",
					"- Milk 800 ml",
					"Left out: Onion\n",
					"No timers.\n",
					"Next is step 1: Fry.",
				].join("\n"),
			);
		}
	});

	it("starts nothing twice, and another dish only when told to", () => {
		const k = kitchen();
		k.ask({ do: "start", recipe: "soup" });
		k.ask({ do: "goTo", step: 2 });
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

	it("goes to a step and gives it to read out, with its amounts", () => {
		const k = kitchen();
		k.ask({ do: "start", recipe: "soup", servings: 4 });
		expect(k.ask({ do: "goTo", step: 2 }).text).toBe(
			[
				"Moved from getting everything out.\n",
				"SOUP, serves 4\n",
				"Step 2 of 3 · Broth. Pour it in and simmer.",
				"Until it is thick.",
				"Uses Milk: 400 ml",
				"20–25 min",
				'Its timer is called "Soup".\n',
				"No timers.\n",
				"Next is step 3: Serve.",
			].join("\n"),
		);
		expect(k.ask({ do: "goTo", step: 2 })).toMatchObject({ edits: 0 });
		expect(k.ask({ do: "goTo", step: 4 })).toMatchObject({ edits: 0, failed: true });
		expect(k.ask({ do: "goTo", step: 3 }).text).toContain("This is the last step.");
		expect(k.see(true)).toContain("Step 1 of 3. Fry.\nUses Onion, chopped: 4");
	});

	it("starts the step's own timer, changes it, and stops it", () => {
		const k = kitchen();
		k.ask({ do: "start", recipe: "soup" });
		expect(k.ask({ do: "setTimer" })).toMatchObject({ edits: 0, failed: true });
		k.ask({ do: "goTo", step: 2 });
		expect(k.ask({ do: "setTimer" }).text).toBe("Started: Soup. Timers: Soup, 20 min left");
		expect(k.ask({ do: "setTimer" }).text).toBe("Already running. Timers: Soup, 20 min left");
		k.at.now += 5 * MIN;
		expect(k.ask({ do: "setTimer", name: "soup", minutes: 17.5 }).text).toBe(
			"Changed: Soup. Timers: Soup, 17 min 30 s left",
		);
		k.ask({ do: "setTimer", name: "step 1" });
		expect(k.ask({ do: "setTimer", name: "Pasta" })).toMatchObject({ edits: 0, failed: true });
		k.ask({ do: "setTimer", name: "Pasta", minutes: 9 });
		k.at.now += 6 * MIN;
		expect(k.see()).toContain(
			"Timers: Soup, 11 min 30 s left; Step 1 is done, 1 min ago; Pasta, 3 min left",
		);
		expect(k.ask({ do: "stopTimer", name: "STEP 1" }).text).toContain("Stopped: Step 1.");
		expect(k.ask({ do: "stopTimer", name: "Step 1" })).toMatchObject({ edits: 0 });
	});

	it("starts no timer before the steps it needs are done", () => {
		const k = kitchen();
		k.ask({ do: "start", recipe: "soup" });
		k.ask({ do: "goTo", step: 1 });
		const early = k.ask({ do: "setTimer", name: "Soup" });
		expect(early).toMatchObject({ edits: 0, failed: true });
		expect(early.text).toContain("step 2 needs step 1 first, and the cooking is at step 1");
		k.ask({ do: "setTimer" });
		expect(k.ask({ do: "goTo", step: 2 }).text).toContain(
			"Waits for Step 1: not to be started before.",
		);
		expect(k.ask({ do: "setTimer" })).toMatchObject({ edits: 0, failed: true });
		k.ask({ do: "stopTimer", name: "Step 1" });
		expect(k.ask({ do: "setTimer" }).text).toContain("Started: Soup");
	});

	it("finishes, and then nothing is being cooked", () => {
		const k = kitchen();
		expect(k.see()).toContain("Nothing is being cooked");
		expect(k.ask({ do: "goTo", step: 1 })).toMatchObject({ edits: 0, failed: true });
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
