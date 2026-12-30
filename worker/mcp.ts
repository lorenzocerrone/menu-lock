/**
 * What an AI app (Claude, or another that speaks MCP) can do here
 * (docs/ROADMAP.md, steps P, E, G and M): look at the plan and the grocery list, change them, and find
 * and change recipes. The login is
 * Cloudflare Access's, which acts as the OAuth server; by the time a request
 * gets here, handle.ts knows who it is, and whether they are on the household's list.
 *
 * MCP is JSON-RPC over POST. A server that only offers tools and keeps no
 * session needs few messages, so there is no library:
 * https://modelcontextprotocol.io/specification/2025-11-25/basic/transports
 * What the tools say is in src/lib/assistant.ts.
 */
import { z } from "zod";
import {
	type Answer,
	describeCooked,
	describeGroceries,
	describeWeek,
	findRecipe,
	noSuchRecipe,
	searchRecipes,
	showRecipe,
} from "../src/lib/assistant";
import { type CookingWish, describeCooking } from "../src/lib/cookingTools";
import type { Data } from "../src/lib/data";
import { type IsoDate, isIsoDate, isoDateIn } from "../src/lib/dates";
import type { Shared } from "../src/lib/edits";
import { facets } from "../src/lib/filters";
import { formatMissing } from "../src/lib/format";
import { type CookedMeal, cookedBefore, lastCooked } from "../src/lib/history";
import { NO_OWN, type Own, type OwnRecipe, withOwn } from "../src/lib/own";
import { MAX_SERVINGS } from "../src/lib/planCodec";
import { MAX_DAYS_AHEAD, type Wanted } from "../src/lib/planning";
import {
	asWritten,
	describeHistory,
	findIngredients,
	newIngredientSchema,
	newRecipeSchema,
	type RecipeWish,
	readVersion,
	type Version,
	writtenSchema,
} from "../src/lib/recipeChanges";

/**
 * The versions spoken, newest first. A newer client that finds neither gets a
 * plain 400 and falls back to `initialize`, which settles on one of these.
 */
const VERSIONS = ["2025-11-25", "2025-06-18"];

/** Web pages that may call this; Claude itself calls from its servers. */
const ORIGINS = ["https://claude.ai", "https://claude.com"];

/** The household as a tool sees it: what it shares, and the meals that are no longer in the plan. */
export type Look = {
	shared: Shared;
	recorded: CookedMeal[];
	/** What was stored and couldn't be read, lately. A household that runs older code doesn't say. */
	missing?: string[];
};
/** Why there is nothing to see: what is stored can't be read, or is from a newer version. */
export type Stopped = { stopped: string };
/** What the tools need of the household (household.ts). */
export type HouseholdTools = {
	/** Its own recipes and ingredients. */
	recipes(): Promise<Own>;
	look(): Promise<Look | Stopped>;
	change(wanted: Wanted, today: IsoDate): Promise<Answer>;
	/** Changes what is being cooked. */
	cook(wish: CookingWish, today: IsoDate): Promise<Answer>;
	/** The stored versions of a recipe, oldest first. */
	versions(id: string): Promise<Version[]>;
	/** Changes a recipe for good; `person` is who asked. */
	changeRecipe(wish: RecipeWish, person: string, today: IsoDate): Promise<Answer>;
};

/**
 * Who is asking (their id), by their login, and their household; or why they get nothing, which every
 * tool then answers. An AI app doesn't say which day it is where it is asked, so it is the household's.
 */
export type Caller =
	| { person: string; household: HouseholdTools; timeZone: string }
	| { refused: string };

type Tool = {
	name: string;
	title: string;
	description: string;
	/** What it takes: checked, and shown to the AI app as JSON Schema. */
	input: z.ZodType;
	annotations: {
		readOnlyHint: boolean;
		destructiveHint: boolean;
		idempotentHint?: true;
		openWorldHint: false;
	};
	run(input: unknown, household: HouseholdTools, today: IsoDate, person: string): Promise<Answer>;
};
/** So that `run` gets what `input` describes. */
const tool = <Input extends z.ZodType>(
	about: Omit<Tool, "input" | "run"> & {
		input: Input;
		run(
			input: z.infer<Input>,
			household: HouseholdTools,
			today: IsoDate,
			person: string,
		): Promise<Answer>;
	},
): Tool => about as Tool;

/** Claude can use these without asking first, and wants both of the first two said. */
const READS = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;
/** Only adds. Like the others that change something, it may be sent again. */
const ADDS = {
	readOnlyHint: false,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: false,
} as const;
const CHANGES = { ...ADDS, destructiveHint: true } as const;

const servings = z.number().int().min(1).max(MAX_SERVINGS).optional();
const dayInput = z.string().describe('A date such as 2026-12-29, or "today" or "tomorrow"');
const pastDay = z.string().refine(isIsoDate, "Not a date such as 2026-12-21");
const mealInput = z.string().describe("The planned meal's id, from get_week");

const ingredientInput = z
	.string()
	.trim()
	.min(1)
	.max(100)
	.describe('Its name in English, such as "onion"');
const amountInput = z.string().trim().min(1).max(50);

const newIngredients = z
	.array(newIngredientSchema)
	.max(50)
	.optional()
	.describe(
		"Ingredients the recipe uses that find_ingredients doesn't know. They are saved with the recipe and can't be changed later, so get the unit and the size of a piece right.",
	);

class CantLook extends Error {}

/** What a tool goes by; when there is nothing to go by, the answer is why (`call`). */
async function lookAt(household: HouseholdTools): Promise<Look> {
	const look = await household.look();
	if ("stopped" in look) throw new CantLook(look.stopped);
	return look;
}

/** The answer, and what can't be read of what it is about. */
function withMissing({ text }: Answer, { missing = [] }: Look): Answer {
	return { text: [text, formatMissing([...new Set(missing)])].filter(Boolean).join("\n\n") };
}

/** Every meal cooked, oldest first: the recorded ones, and the last days of the plan. */
const cookedIn = ({ shared, recorded }: Look, today: IsoDate, data: Data): CookedMeal[] =>
	[...recorded, ...cookedBefore(shared.plan, today, data)].sort((a, b) =>
		a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
	);

/** When each recipe was last cooked, and what is planned. */
function datesIn(look: Look, today: IsoDate, data: Data) {
	return { cooked: lastCooked(cookedIn(look, today, data)), planned: look.shared.plan, today };
}

/** The recipes a caller can use. */
type Recipes = {
	/** Those of every household. */
	shared: Data;
	own: Own;
	/** The two together. */
	data: Data;
	/** What of its own can't be read. */
	problems: string[];
};

/** Which version of a recipe there is, and whether it could be read. */
function versionOf(id: string, { shared, own, data }: Recipes) {
	const entry = (own.recipes as OwnRecipe[]).find((recipe) => recipe.id === id);
	const version = entry?.version ?? 0;
	const original = !entry || entry.recipe === null;
	const unreadable = !original && data.recipeById.get(id) === shared.recipeById.get(id);
	const about = [
		original
			? ""
			: unreadable
				? `this is the original: the household's own version ${version} can't be read, tell the person`
				: `the household's own version ${version}`,
		entry?.hidden ? "hidden from the recipes" : "",
	];
	return { version, about: about.filter(Boolean).join(" · ") };
}

/** The tools for these recipes: which tags and cuisines can be asked for depends on them. */
function toolsFor(recipes: Recipes): Tool[] {
	const { shared, data } = recipes;
	const { tags, cuisines } = facets(data.recipes);
	return [
		tool({
			name: "get_week",
			title: "See the plan",
			description:
				"Shows the household's meal plan in menu.lock from today on: every planned meal with its day, servings, id and what is still to buy for it, and which of the next 7 days are free. It ends with the groceries that are for no day and still to buy, if there are any. For what there is to buy altogether, use get_groceries, which adds it up. Also says what day today is.",
			input: z.strictObject({}),
			annotations: READS,
			run: async (_, household, today) => {
				const look = await lookAt(household);
				return withMissing(describeWeek(look.shared, today, data), look);
			},
		}),
		tool({
			name: "get_groceries",
			title: "See the grocery list",
			description:
				"Shows the household's grocery list in menu.lock, by aisle: what the planned meals need, added up, with the recipes it is for, and the items that are for no day, which are always on it. First what is still to buy, then what is bought or at home already. Marking something as bought or at home is done in the app.",
			input: z.strictObject({
				days: z
					.number()
					.int()
					.min(1)
					.max(MAX_DAYS_AHEAD + 1)
					.optional()
					.describe(
						"Only for the meals of this many days, today included: 1 is today, 2 today and tomorrow. Everything planned if absent",
					),
			}),
			annotations: READS,
			run: async ({ days }, household, today) => {
				const look = await lookAt(household);
				const range = days === undefined ? "all" : { days };
				return withMissing(describeGroceries(look.shared, range, today, data), look);
			},
		}),
		tool({
			name: "get_history",
			title: "See what was cooked",
			description:
				"Shows what the household cooked, from menu.lock's records: each past day with its meals, servings and ingredient changes, and how often each recipe was made in that time. A planned meal counts as cooked once its day has passed. With nothing given it shows the last two weeks. Work out days such as \"last week\" (Monday to Sunday) from today's date, which get_week says. What is planned for today and later is in get_week; how a recipe itself was changed is in recipe_history.",
			input: z.strictObject({
				from: pastDay.optional().describe("The first day, such as 2026-12-21"),
				to: pastDay.optional().describe("The last day, included; yesterday if absent"),
				recipe: z
					.string()
					.trim()
					.min(1)
					.optional()
					.describe(
						"Only this recipe, by its id or title; as far back as the records go if there is no from",
					),
			}),
			annotations: READS,
			run: async (wish, household, today) => {
				const look = await lookAt(household);
				return describeCooked(wish, cookedIn(look, today, data), today, data);
			},
		}),
		tool({
			name: "search_recipes",
			title: "Find recipes",
			description:
				"Finds recipes in the household's collection in menu.lock. Everything given must fit; with nothing given it lists them all. For each: time, servings, tags, id, when it was last cooked and when it is planned. get_recipe has the ingredients and steps.",
			input: z.strictObject({
				words: z.string().optional().describe("Words in the title or description, in English"),
				ingredients: z
					.array(z.string().trim().min(1))
					.optional()
					.describe(
						'Ingredients the recipe must all have, in English, such as "chicken" or "leek"',
					),
				max_minutes: z
					.number()
					.positive()
					.optional()
					.describe("The most minutes, preparing and cooking together"),
				tags: z.array(z.enum(tags)).optional().describe("Tags the recipe must all have"),
				cuisine: z.enum(cuisines).optional(),
				vegetarian: z
					.boolean()
					.optional()
					.describe("true: only without meat and fish; false: only with"),
				hidden: z.boolean().optional().describe("true: only the ones that hide_recipe hid"),
			}),
			annotations: READS,
			run: async (search, household, today) => {
				const dates = datesIn(await lookAt(household), today, data);
				const { text } = searchRecipes(search, dates, data);
				if (recipes.problems.length === 0) return { text };
				return {
					text: `${text}\nTell the person that some of the household's own recipes can't be read: ${recipes.problems.join("; ")}.`,
				};
			},
		}),
		tool({
			name: "get_recipe",
			title: "Read a recipe",
			description:
				"Shows one recipe from menu.lock with all its ingredients, amounts and steps. The amounts are for the servings asked for. With to_change it also gives the whole recipe as data with its version: what change_recipe takes, and what a recipe file in the menu.lock repository looks like.",
			input: z.strictObject({
				recipe: z.string().describe("The recipe's id, from search_recipes"),
				servings: servings.describe("For how many; the recipe's own number if absent"),
				to_change: z.boolean().optional().describe("true: to change it for good"),
			}),
			annotations: READS,
			run: async ({ recipe: name, servings, to_change }, household, today) => {
				const recipe = findRecipe(name, data);
				const { version, about } = versionOf(recipe?.id ?? "", recipes);
				const dates = datesIn(await lookAt(household), today, data);
				const answer = showRecipe(name, servings, dates, data, about);
				if (!recipe || !to_change) return answer;
				return { text: `${answer.text}\n\n${asWritten(recipe, version, recipes)}` };
			},
		}),
		tool({
			name: "find_ingredients",
			title: "Look up ingredients",
			description:
				"Looks up ingredients in menu.lock by name, for writing a recipe: the key a recipe uses, the unit it is bought in and what one piece is. Without an exact match it gives the nearest ones: decide whether one is the same thing to buy. When there is nothing like it, try the other names it goes by (rolled oats, porridge oats) before you take it for a new one.",
			input: z.strictObject({
				names: z
					.array(z.string().trim().min(1).max(100))
					.min(1)
					.max(50)
					.describe('In English, such as "guanciale" or "red onion"'),
			}),
			annotations: READS,
			run: async ({ names }) => findIngredients(names, data),
		}),
		tool({
			name: "change_recipe",
			title: "Change a recipe for good",
			description:
				"Changes a recipe in menu.lock for good, for this household: everyone sees it at once, and planned meals and the grocery list follow. The recipe as it was is kept and can be brought back. First read it with get_recipe and to_change, then send the whole recipe back with the change in it and everything else as it was, steps included; where a step or the description names an amount that changes, change it there too, and keep the details of the steps (what they use, times, tools) true to the change. An exact change the person asked for: save it straight away and say what changed. Anything you had to choose or guess: show it first and save it when the person agrees. When asked to make a recipe for another number of people, ask whether that is once or for good: once is update_meal, or get_recipe with servings; for good means changing servings and every amount with it. For another amount or ingredient in one planned meal only, use change_meal instead. Look up an ingredient that wasn't in it with find_ingredients; one that isn't there goes in new_ingredients.",
			input: z.strictObject({
				version: z
					.number()
					.int()
					.min(0)
					.describe("The version you read and changed, from get_recipe"),
				recipe: writtenSchema.describe("The whole recipe, with the change in it"),
				new_ingredients: newIngredients,
			}),
			annotations: ADDS,
			run: ({ version, recipe, new_ingredients: ingredients = [] }, household, today, person) =>
				household.changeRecipe({ do: "change", version, recipe, ingredients }, person, today),
		}),
		tool({
			name: "add_recipe",
			title: "Add a new recipe",
			description: `Adds a new recipe to menu.lock for this household, from a text, a photo of a recipe or what the person tells you; everyone sees it at once and it can be planned like any other. First see with search_recipes whether the dish is there already: then ask whether to change that one instead. Look up every ingredient with find_ingredients, all in one call, and use an existing one whenever it is the same thing to buy; the rest goes in new_ingredients. Always show the person the whole recipe first, with the new ingredients and everything you had to guess or convert, and what you couldn't read, and save it only when they agree. Never make up an amount: leave it out for "to taste". Write amounts in a unit that converts into the one the ingredient is bought in, so that the grocery list can add them up: 1 tsp is 5 ml and a cup 240 ml, but there are no densities, so give flour, sugar or butter in grams (1 cup of flour is about 125 g, of sugar 200 g). Write the steps short and in your own words, one action each, and a description of one sentence. Give each step the details you know: the ingredients it uses, its time, the oven, the tools. They are for cooking step by step, so leave out of the text what they say, give chopping and boiling water a step of their own, and count the oven's time from when it is hot. Tags in use: ${tags.join(", ")}; cuisines: ${cuisines.join(", ")}. "vegetarian" is no tag: menu.lock works it out.`,
			input: z.strictObject({
				recipe: newRecipeSchema,
				new_ingredients: newIngredients,
			}),
			annotations: ADDS,
			run: ({ recipe, new_ingredients: ingredients = [] }, household, today, person) =>
				household.changeRecipe({ do: "add", recipe, ingredients }, person, today),
		}),
		tool({
			name: "hide_recipe",
			title: "Remove a recipe from the list",
			description:
				"Takes a recipe out of this household's recipes in menu.lock: it can no longer be found or planned. Meals already planned keep it, with their shopping. Nothing is deleted: search_recipes with hidden finds it, and restore_recipe brings it back. Use it when the person asks to remove or delete a recipe. If get_recipe says it is the household's own version of a recipe that has an original (recipe_history shows a version 0), ask first whether to remove the dish or to go back to the original.",
			input: z.strictObject({
				recipe: z.string().describe("The recipe's id, from search_recipes"),
			}),
			annotations: CHANGES,
			run: ({ recipe }, household, today, person) =>
				household.changeRecipe({ do: "hide", recipe }, person, today),
		}),
		tool({
			name: "recipe_history",
			title: "See how a recipe changed",
			description:
				"Lists the versions of a recipe in menu.lock: when each was made, by whom and what changed. With a version it shows that one whole.",
			input: z.strictObject({
				recipe: z.string().describe("The recipe's id, from search_recipes"),
				version: z.number().int().min(0).optional().describe("0 is the original"),
			}),
			annotations: READS,
			run: async ({ recipe: name, version }, household) => {
				const recipe = findRecipe(name, data);
				if (!recipe) return { text: noSuchRecipe(name, data), failed: true };
				const versions = await household.versions(recipe.id);
				if (version === undefined) return describeHistory(recipe, versions, shared);
				const stored = versions.find((one) => one.version === version);
				const original = version === 0 || stored?.recipe === null;
				const old = original
					? shared.recipeById.get(recipe.id)
					: readVersion(stored?.recipe, recipe.id, data);
				return old
					? { text: asWritten(old, version, recipes) }
					: { text: `There is no version ${version} that can be read.`, failed: true };
			},
		}),
		tool({
			name: "restore_recipe",
			title: "Go back to an earlier version of a recipe",
			description:
				"Makes a recipe in menu.lock what it was in an earlier version, or the original with version 0. This is how a change is undone. It is saved as a new version, so nothing is lost and it can be undone too. When the person asks for it, do it straight away and say what changed.",
			input: z.strictObject({
				recipe: z.string().describe("The recipe's id, from search_recipes"),
				version: z
					.number()
					.int()
					.min(0)
					.describe("The version to go back to, from recipe_history; 0 is the original"),
			}),
			annotations: ADDS,
			run: (wish, household, today, person) =>
				household.changeRecipe({ do: "restore", ...wish }, person, today),
		}),
		tool({
			name: "add_meals",
			title: "Add meals to the plan",
			description:
				"Adds recipes to days of the household's meal plan in menu.lock; everyone in the household sees it at once, and the grocery list follows. For meals the person named, add them straight away and say what was added. For meals you chose, suggest them first and add them when the person agrees. A recipe goes on a day only once: for more of it, raise the servings with update_meal. If one meal can't be added, none is.",
			input: z.strictObject({
				meals: z
					.array(
						z.strictObject({
							recipe: z.string().describe("The recipe's id, from search_recipes"),
							day: dayInput,
							servings: servings.describe("For how many; the recipe's own number if absent"),
						}),
					)
					.min(1)
					.max(50),
			}),
			annotations: ADDS,
			run: ({ meals }, household, today) => household.change({ do: "add", meals }, today),
		}),
		tool({
			name: "update_meal",
			title: "Move a meal or change its servings",
			description:
				"Gives a planned meal in menu.lock another day, other servings, or both. An extra on a day can only move.",
			input: z.strictObject({
				meal: mealInput,
				day: dayInput.optional(),
				servings: servings.describe("For how many from now on, not how many more"),
			}),
			annotations: CHANGES,
			run: (change, household, today) => household.change({ do: "update", ...change }, today),
		}),
		tool({
			name: "change_meal",
			title: "Change the ingredients of one meal",
			description:
				"Changes ingredients of one planned meal in menu.lock, for that meal only: leave one out, swap it for another, set how much there is of it, add one, or put one back to what the recipe has. The recipe stays as it is, and the grocery list follows. When it isn't clear whether the person means this once or for good, ask; for good is change_recipe. All quantities are for the servings the meal is planned for, as get_week shows them. An exact change the person asked for: make it straight away and say what changed. Anything you chose, such as what to use instead or how much: suggest it first and make it when the person agrees. Before you swap in or add something, look it up with find_ingredients and use the name of an existing ingredient when it is the same thing to buy. Only when there is none, and the person named it, send it as they said it, with a quantity if they gave one: it is then kept as written, not scaled with the servings and not added up on the grocery list. The steps of the recipe don't change with it: say so when it matters for cooking. If one change can't be made, none is.",
			input: z.strictObject({
				meal: mealInput,
				changes: z
					.array(
						z.discriminatedUnion("do", [
							z.strictObject({ do: z.literal("leave_out"), ingredient: ingredientInput }),
							z.strictObject({
								do: z.literal("swap"),
								ingredient: ingredientInput.describe("The one to replace"),
								instead: ingredientInput.describe("The one to use instead"),
								quantity: amountInput
									.optional()
									.describe(
										'How much of the new one, such as "300 g", "2" or "to taste"; as much as there is in the recipe of the one it replaces if absent',
									),
							}),
							z.strictObject({
								do: z.literal("set"),
								ingredient: ingredientInput,
								quantity: amountInput.describe(
									'How much there should be altogether, not how much more, such as "300 g", "2" or "to taste"',
								),
							}),
							z.strictObject({
								do: z.literal("add"),
								ingredient: ingredientInput,
								quantity: amountInput
									.optional()
									.describe('Such as "300 g" or "2"; to taste if absent'),
							}),
							z.strictObject({
								do: z
									.literal("put_back")
									.describe("Undoes the change to this ingredient; one that was added goes"),
								ingredient: ingredientInput,
							}),
						]),
					)
					.min(1)
					.max(50),
			}),
			annotations: CHANGES,
			run: (wanted, household, today) => household.change({ do: "changeMeal", ...wanted }, today),
		}),
		tool({
			name: "remove_meal",
			title: "Remove a meal from the plan",
			description:
				"Takes one planned meal, or an extra on a day, off the plan in menu.lock. One meal the person named, without ingredient changes: remove it straight away. Before removing more than one meal, also when asked to clear the plan, or a meal that get_week shows as changed, always ask first: say which meals would go, with their ingredient changes, and remove them only when the person agrees. Adding a recipe again doesn't bring its ingredient changes back by itself.",
			input: z.strictObject({ meal: mealInput }),
			annotations: CHANGES,
			run: ({ meal }, household, today) => household.change({ do: "remove", meal }, today),
		}),
		tool({
			name: "add_groceries",
			title: "Put items on the grocery list",
			description:
				"Puts items on the household's grocery list in menu.lock that are for no planned meal, such as milk or dish soap; everyone in the household sees it at once. What planned meals need is on the list by itself: don't add it. For items the person named, add them straight away and say what was added. For items you chose, suggest them first and add them when the person agrees. An item is on the list once: adding it again with a quantity sets that quantity, and without one changes nothing. So for \"one more\", look with get_groceries how much there is and give the new total. Something menu.lock doesn't know is kept as written.",
			input: z.strictObject({
				items: z
					.array(
						z.strictObject({
							name: z
								.string()
								.trim()
								.min(1)
								.max(100)
								.describe('Only what it is, in English, such as "milk" or "bin bags"'),
							quantity: z
								.string()
								.trim()
								.min(1)
								.max(50)
								.optional()
								.describe(
									'How much there should be, not counting what planned meals need, such as "2 l", "500 g", "3" or "1 pack". Leave it out if the person didn\'t say',
								),
						}),
					)
					.min(1)
					.max(50),
			}),
			annotations: CHANGES,
			run: ({ items }, household, today) => household.change({ do: "addGroceries", items }, today),
		}),
		tool({
			name: "remove_grocery",
			title: "Take an item off the grocery list",
			description:
				"Takes one item that is for no planned meal off the household's grocery list in menu.lock, whatever its quantity. One item the person named: remove it straight away. Before removing more than one, also when asked to clear the list, always ask first: say which items would go, and remove them only when the person agrees. It doesn't record that something was bought: when the person bought it, say that this is marked in the app. What a planned meal needs can't be removed here.",
			input: z.strictObject({
				name: z
					.string()
					.trim()
					.min(1)
					.max(100)
					.describe("The item's name, as get_groceries has it"),
			}),
			annotations: CHANGES,
			run: ({ name }, household, today) => household.change({ do: "removeGrocery", name }, today),
		}),
		tool({
			name: "get_cooking",
			title: "See what is being cooked",
			description:
				'Shows the dish the household is cooking right now in menu.lock: the steps that can be done now, with their ingredients and amounts, the timers with the time left, and what comes later and what it waits for. Several steps may be possible at once: a sauce can simmer while something else is prepared. Use it for "what can I do now?", and before you go by where you think it is, as someone may also tap the screen in the kitchen. Answer briefly: the person is cooking, and may be listening instead of reading. When several steps are possible, name them in a few words each and suggest one. Give amounts and times as they are here; don\'t work them out from the recipe.',
			input: z.strictObject({
				all_steps: z
					.boolean()
					.optional()
					.describe("true: every step with its amounts, to answer something about another step"),
			}),
			annotations: READS,
			run: async ({ all_steps: whole }, household, today) => {
				const { shared } = await lookAt(household);
				return describeCooking(shared, { today, now: Date.now(), data }, whole);
			},
		}),
		tool({
			name: "start_cooking",
			title: "Start cooking",
			description:
				"Opens a recipe in menu.lock's cooking mode, on every screen of the household, so that the person can follow it step by step with you and without touching anything. Do it straight away when the person wants to cook. It begins with what to get out; mark_step 0 as done when they have it. Give the planned meal's id from get_week when it is one, so that its servings and changed ingredients count; with only a recipe, today's meal of it is used if there is one. The household cooks one dish at a time.",
			input: z.strictObject({
				meal: z.string().optional().describe("The planned meal's id, from get_week"),
				recipe: z.string().optional().describe("Or the recipe's id, from search_recipes"),
				servings: servings.describe("For how many; as planned if absent"),
				replace: z
					.boolean()
					.optional()
					.describe("true: stop the other dish that is being cooked. Only when the person agreed"),
			}),
			annotations: CHANGES,
			run: (wish, household, today) => household.cook({ do: "start", ...wish }, today),
		}),
		tool({
			name: "mark_step",
			title: "Mark a step as done",
			description:
				'Says that a step of the dish being cooked is done, on every screen, and with it that its timer is no longer needed. The answer has what can be done now, to read out in a sentence or two: what to do and the amounts, and offer the timer if the step has one. "Next" or "done" means the step the person is busy with: when several are going on or could be meant and you can\'t tell which, ask. Only mark what the person says is done, never because a timer ended. done: false opens a step again, and those that needed it.',
			input: z.strictObject({
				step: z
					.number()
					.int()
					.min(0)
					.max(1000)
					.describe("The step's number, from get_cooking; 0 is getting everything out"),
				done: z.boolean().default(true).describe("false: it isn't done after all"),
			}),
			annotations: ADDS,
			run: ({ step, done }, household, today) => household.cook({ do: "mark", step, done }, today),
		}),
		tool({
			name: "set_timer",
			title: "Start or change a timer",
			description:
				"Starts a timer of the dish being cooked, or gives a running one another time. It shows on every screen and rings on the one in the kitchen; you can't tell the person when it ends. Only when the person asks for it or agrees: a timer never starts by itself. A step's timer can only start when the steps it needs are done. With nothing given it starts the timer of the step that can be started, if there is only one. For \"2 more minutes\", look with get_cooking how much is left and give the new total.",
			input: z.strictObject({
				name: z
					.string()
					.trim()
					.min(1)
					.max(60)
					.optional()
					.describe('Which one, such as "Rice" or "step 6". A new name makes a new timer'),
				minutes: z
					.number()
					.positive()
					.max(24 * 60)
					.optional()
					.describe(
						"How long from now, not how much more; 1.5 is a minute and a half. As the step says if absent",
					),
			}),
			annotations: ADDS,
			run: (wish, household, today) => household.cook({ do: "setTimer", ...wish }, today),
		}),
		tool({
			name: "stop_timer",
			title: "Stop a timer",
			description:
				"Takes a timer of the dish being cooked away on every screen, and with it the ringing when it is done. The step stays open: when it is done, mark_step does both.",
			input: z.strictObject({
				name: z.string().trim().min(1).max(60).describe("Its name, from get_cooking"),
			}),
			annotations: CHANGES,
			run: ({ name }, household, today) => household.cook({ do: "stopTimer", name }, today),
		}),
		tool({
			name: "finish_cooking",
			title: "Finish cooking",
			description:
				"Ends cooking mode on every screen, with its timers. When the person says that the dish is ready or that they stop. If steps are left, or a timer is running, and they didn't clearly say so, ask first. The plan stays as it is.",
			input: z.strictObject({}),
			annotations: CHANGES,
			run: (_, household, today) => household.cook({ do: "finish" }, today),
		}),
	];
}

/** The tools as an AI app is told about them. */
const listed = (tools: Tool[]) =>
	tools.map(({ run: _, input, ...about }) => ({ ...about, inputSchema: z.toJSONSchema(input) }));

const messageSchema = z.object({
	jsonrpc: z.literal("2.0"),
	id: z.union([z.string(), z.number()]).optional(),
	/** Absent in an answer to something the server asked, and it never asks. */
	method: z.string().optional(),
	params: z.record(z.string(), z.unknown()).optional(),
});

type Reply = { result: unknown } | { error: { code: number; message: string } };
const failed = (code: number, message: string): Reply => ({ error: { code, message } });

async function reply(
	method: string,
	params: Record<string, unknown>,
	caller: Caller,
	shared: Data,
	today: IsoDate,
): Promise<Reply> {
	switch (method) {
		case "initialize": {
			const wanted = VERSIONS.find((version) => version === params.protocolVersion);
			return {
				result: {
					protocolVersion: wanted ?? VERSIONS[0],
					capabilities: { tools: {} },
					serverInfo: { name: "menu.lock", version: "1" },
				},
			};
		}
		case "ping":
			return { result: {} };
		case "tools/list":
			return { result: { tools: listed(toolsFor(await recipesOf(caller, shared))) } };
		case "tools/call":
			return call(params, caller, await recipesOf(caller, shared), today);
		default:
			return failed(-32601, "Method not found");
	}
}

async function recipesOf(caller: Caller, shared: Data): Promise<Recipes> {
	const none = { shared, own: NO_OWN, data: shared, problems: [] };
	if ("refused" in caller) return none;
	try {
		const own = await caller.household.recipes();
		return { shared, own, ...withOwn(shared, own) };
	} catch (error) {
		// For some minutes after a deploy the household may still run the code before this one.
		console.error("No own recipes", error);
		return none;
	}
}

/**
 * What to say when a tool failed. Unless there was nothing to look at, most likely the household still
 * runs the code from before a tool, for some minutes after a deploy.
 */
function unsure(error: unknown): Answer {
	if (error instanceof CantLook) return { text: error.message, failed: true };
	console.error("A tool failed", error);
	return {
		text: "Something went wrong in menu.lock, and it may not have been done. Wait a minute, look whether it was, and try again if not.",
		failed: true,
	};
}

/** Runs a tool. A mistake in what it was given is an answer too: one the AI app can act on. */
async function call(
	params: Record<string, unknown>,
	caller: Caller,
	recipes: Recipes,
	today: IsoDate,
): Promise<Reply> {
	const wanted = toolsFor(recipes).find(({ name }) => name === params.name);
	if (!wanted) return failed(-32602, "Unknown tool");
	const input = wanted.input.safeParse(params.arguments ?? {});
	const answer: Answer =
		"refused" in caller
			? { text: caller.refused, failed: true }
			: input.success
				? await wanted.run(input.data, caller.household, today, caller.person).catch(unsure)
				: { text: z.prettifyError(input.error), failed: true };
	return {
		result: { content: [{ type: "text", text: answer.text }], isError: answer.failed === true },
	};
}

const json = (body: Reply, id: string | number | null, status = 200) =>
	Response.json(
		{ jsonrpc: "2.0", id, ...body },
		{ status, headers: { "Cache-Control": "no-store" } },
	);

/**
 * Answers one MCP request about the `shared` recipes and the caller's own, at `now` (ms). Someone who isn't on
 * the list can connect too: an AI app shows a tool's answer, but calls a refused connection broken.
 */
export async function handleMcp(
	request: Request,
	caller: Caller,
	shared: Data,
	now: number,
): Promise<Response> {
	if (request.method !== "POST")
		return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
	// Another site could otherwise use the visitor's login. Browsers ask first before
	// they send JSON across sites, and always say where a request comes from.
	const origin = request.headers.get("Origin");
	if (origin !== null && ![new URL(request.url).origin, ...ORIGINS].includes(origin))
		return new Response("Wrong origin", { status: 403 });
	if (!/^application\/json\s*(;|$)/i.test(request.headers.get("Content-Type") ?? ""))
		return new Response("Send JSON", { status: 415 });
	const version = request.headers.get("MCP-Protocol-Version");
	if (version !== null && !VERSIONS.includes(version))
		return new Response("Unsupported protocol version", { status: 400 });

	const sent: unknown = await request.json().catch(() => undefined);
	if (sent === undefined) return json(failed(-32700, "Not JSON"), null, 400);
	const message = messageSchema.safeParse(sent);
	if (!message.success) return json(failed(-32600, "Not a request"), null, 400);
	const { id, method, params = {} } = message.data;
	// Something it only tells us: nothing to answer.
	if (id === undefined || method === undefined) return new Response(null, { status: 202 });
	const today = isoDateIn(new Date(now), "refused" in caller ? "UTC" : caller.timeZone);
	return json(await reply(method, params, caller, shared, today), id);
}
