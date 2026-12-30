import {
	createHashHistory,
	createRootRoute,
	createRoute,
	createRouter,
} from "@tanstack/react-router";
import { z } from "zod";
import { type QuerySearch, queryFromSearch, queryToSearch } from "./lib/filters";
import { CookPage } from "./routes/cook";
import { DeletedPage } from "./routes/deleted";
import { EditRecipePage, NewRecipePage } from "./routes/editRecipe";
import { GroceryPage } from "./routes/grocery";
import { HouseholdPage } from "./routes/household";
import { NotFoundPage } from "./routes/notFound";
import { PlannerPage } from "./routes/planner";
import { RecipePage } from "./routes/recipe";
import { RecipesPage } from "./routes/recipes";
import { Shell } from "./ui/Shell";

const rootRoute = createRootRoute({
	// An address that is no page: still the app, with its tabs and a way back.
	notFoundComponent: () => (
		<Shell>
			<NotFoundPage />
		</Shell>
	),
});

/** The app frame (wordmark and tabs) around the three pages. */
const shellRoute = createRoute({
	getParentRoute: () => rootRoute,
	id: "shell",
	component: Shell,
});

/** What the app opens on. */
const plannerRoute = createRoute({
	getParentRoute: () => shellRoute,
	path: "/",
	component: PlannerPage,
});

const recipesRoute = createRoute({
	getParentRoute: () => shellRoute,
	path: "/recipes",
	component: RecipesPage,
	// The recipe search and filters (q, diet, by, cuisine, tag, time, sort), cleaned of anything unreadable.
	validateSearch: (search: Record<string, unknown>): QuerySearch =>
		queryToSearch(queryFromSearch(search)),
});

const recipeRoute = createRoute({
	getParentRoute: () => shellRoute,
	path: "/recipe/$id",
	component: RecipePage,
	// `meal` (a planned meal's id) opens the recipe as that planned meal has it.
	validateSearch: z.object({
		meal: z
			.string()
			.regex(/^[\w-]{1,64}$/)
			.optional()
			.catch(undefined),
	}),
});

/** The form that changes a recipe for everyone. */
const editRecipeRoute = createRoute({
	getParentRoute: () => shellRoute,
	path: "/recipe/$id/edit",
	component: EditRecipePage,
});

/** The same form for a recipe that isn't there yet. No recipe has the id "new". */
const newRecipeRoute = createRoute({
	getParentRoute: () => shellRoute,
	path: "/recipe/new",
	component: NewRecipePage,
});

/** The household's things that are on no other page: its deleted recipes, and starting over. */
const householdRoute = createRoute({
	getParentRoute: () => shellRoute,
	path: "/household",
	component: HouseholdPage,
});

/** The deleted recipes, to bring back. */
const deletedRoute = createRoute({
	getParentRoute: () => shellRoute,
	path: "/deleted",
	component: DeletedPage,
});

const groceryRoute = createRoute({
	getParentRoute: () => shellRoute,
	path: "/grocery",
	component: GroceryPage,
});

/** What the household is cooking, one step at a time. */
const cookRoute = createRoute({
	getParentRoute: () => shellRoute,
	path: "/cook",
	component: CookPage,
});

const routeTree = rootRoute.addChildren([
	shellRoute.addChildren([
		plannerRoute,
		recipesRoute,
		recipeRoute,
		editRecipeRoute,
		newRecipeRoute,
		householdRoute,
		deletedRoute,
		groceryRoute,
		cookRoute,
	]),
]);

export const router = createRouter({
	routeTree,
	// Hash routing: URLs look like /#/grocery, so the only page is index.html
	// and no 404 fallback is needed.
	history: createHashHistory(),
});

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}
