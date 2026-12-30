import { expect, it } from "vitest";
import { fixtureData, recipeFile } from "./fixtures";
import { cookedBefore, lastCooked } from "./history";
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

it("keeps the last of several times a recipe was cooked, and what was known before", () => {
	const meals = ["2026-02-01", "2026-03-01", "2026-01-01"].map((date) => ({ recipe: "dal", date }));
	const known = { dal: "2025-01-01", soup: "2025-06-01" };
	expect(Object.fromEntries(lastCooked(meals, known))).toEqual({
		dal: "2026-03-01",
		soup: "2025-06-01",
	});
	expect(lastCooked([], { dal: "2027-01-01" }).get("dal")).toBe("2027-01-01");
});
