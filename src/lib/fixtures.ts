/** Test fixtures shared by the logic tests. Not imported by the app. */
import { type Data, loadData, type RecipeFile } from "./data";
import type { IsoDate } from "./dates";
import type { EntryId, Extra, MealChange, Plan } from "./plan";
import * as plans from "./plan";

/** A small dictionary shared by the logic tests. */
export const DICTIONARY = {
	onion: { name: "Onion", unit: "g", aisle: "Produce", count: { per_piece: 150 } },
	garlic: { name: "Garlic", unit: "g", aisle: "Produce", count: { label: "clove", per_piece: 4 } },
	olive_oil: { name: "Olive oil", unit: "ml", aisle: "Spices & Oils" },
	chopped_tomatoes: {
		name: "Chopped tomatoes",
		unit: "pcs",
		aisle: "Pantry",
		count: { label: "can", per_piece: 400 },
		aliases: ["tinned tomatoes", "canned tomatoes"],
	},
	egg: { name: "Egg", unit: "pcs", aisle: "Dairy & Eggs" },
	lemon: { name: "Lemon", unit: "pcs", aisle: "Produce" },
	salt: { name: "Salt", unit: "g", aisle: "Spices & Oils" },
	scallion: {
		name: "Scallion",
		unit: "g",
		aisle: "Produce",
		count: { per_piece: 15 },
		aliases: ["spring onion", "green onion"],
	},
	guanciale: { name: "Guanciale", unit: "g", aisle: "Meat" },
	milk: { name: "Milk", unit: "ml", aisle: "Dairy & Eggs" },
	bread: {
		name: "Bread",
		unit: "pcs",
		aisle: "Bakery",
		count: { label: "loaf", plural: "loaves" },
	},
	breadcrumbs: { name: "Breadcrumbs", unit: "g", aisle: "Pantry" },
	gelatin: { name: "Gelatin sheets", unit: "g", aisle: "Pantry", vegetarian: false },
	flour: { name: "Flour", unit: "g", aisle: "Bakery" },
	bin_bags: {
		name: "Bin bags",
		unit: "pcs",
		aisle: "Household",
		count: { label: "roll" },
		aliases: ["trash bags"],
	},
	salmon: {
		name: "Salmon fillet",
		unit: "g",
		aisle: "Fish",
		count: { label: "fillet", per_piece: 125 },
	},
} as const;

type Line = {
	ingredient: string;
	amount?: number;
	unit?: string;
	note?: string;
	optional?: boolean;
};

export function recipeFile(
	id: string,
	servings: number,
	ingredients: Line[],
	extra = {},
): RecipeFile {
	return {
		file: `${id}.json`,
		json: {
			id,
			title: id.toUpperCase(),
			author: "Claude",
			servings,
			ingredients,
			steps: ["Cook."],
			...extra,
		},
	};
}

/** Resolved data for a set of recipe files; throws on any validation problem. */
export function fixtureData(files: RecipeFile[], dictionary: unknown = DICTIONARY): Data {
	const { data, problems } = loadData(dictionary, files);
	if (!data) throw new Error(`fixture does not load:\n${problems.join("\n")}`);
	return data;
}

let made = 0;
/** A new id, as src/state/newId.ts gives the app. */
export const testId = (): EntryId => `test-${++made}`;

/*
 * The plan's operations for tests that are not about ids: what is added gets a
 * new one, and what is changed is found by its place.
 */
export const addMeal = (
	plan: Plan,
	date: IsoDate,
	recipe: string,
	servings?: number,
	recipeServings?: number,
): Plan => plans.addMeal(plan, date, testId(), recipe, servings, recipeServings);
export const addItem = (plan: Plan, date: IsoDate, item: Extra, buy: boolean): Plan =>
	plans.addItem(plan, date, testId(), item, buy);
export const addExtra = (plan: Plan, item: Extra): Plan => plans.addExtra(plan, testId(), item);

/** The id of the `index`-th meal of a day; throws when there is none. */
export function idAt(plan: Plan, date: IsoDate, index: number): EntryId {
	const meal = plans.day(plan, date)[index];
	if (!meal) throw new Error(`no meal ${index} on ${date}`);
	return meal.id;
}
export const setServings = (
	plan: Plan,
	date: IsoDate,
	index: number,
	servings: number | undefined,
	recipeServings?: number,
): Plan => plans.setServings(plan, idAt(plan, date, index), servings, recipeServings);
export const setChanges = (plan: Plan, date: IsoDate, index: number, changes: MealChange[]): Plan =>
	plans.setChanges(plan, idAt(plan, date, index), changes);

const withoutId = <T extends { id: EntryId }>({ id: _, ...rest }: T): Omit<T, "id"> => rest;

/** What is on a plan, without the ids: for comparing two that were made apart. */
export function bare(plan: Plan) {
	return {
		dates: Object.fromEntries(
			Object.entries(plan.dates).map(([date, meals]) => [date, meals.map(withoutId)]),
		),
		extras: plan.extras.map(({ item }) => item),
	};
}
