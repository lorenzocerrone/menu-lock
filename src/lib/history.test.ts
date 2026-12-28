import { expect, it } from "vitest";
import { fixtureData, recipeFile } from "./fixtures";
import { cookedBefore } from "./history";
import type { Plan } from "./plan";

const data = fixtureData([recipeFile("dal", 4, [{ ingredient: "onion", amount: 1 }])]);

it("is every recipe of the days before, as it was cooked, and no extras", () => {
	const plan: Plan = {
		dates: {
			"2026-10-26": [{ id: "today", recipe: "dal" }],
			"2026-10-25": [
				{ id: "b", recipe: "dal", servings: 6, changes: [{ kind: "skip", key: "onion" }] },
				{ id: "salmon", item: { kind: "catalog", key: "salmon" }, buy: true },
				{ id: "gone", recipe: "old_soup" },
			],
			"2026-10-24": [{ id: "a", recipe: "dal" }],
		},
		extras: [],
	};
	expect(cookedBefore(plan, "2026-10-26", data)).toEqual([
		{ id: "a", date: "2026-10-24", recipe: "dal", title: "DAL", servings: 4 },
		{
			id: "b",
			date: "2026-10-25",
			recipe: "dal",
			title: "DAL",
			servings: 6,
			changes: [{ kind: "skip", key: "onion" }],
		},
		{ id: "gone", date: "2026-10-25", recipe: "old_soup", title: "old_soup", servings: null },
	]);
});
