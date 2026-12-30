import { findRecipe } from "../lib/assistant";
import type { Recipe } from "../lib/data";
import { store } from "./app";

/** The recipe with that title, once this phone has it: a saved one arrives over the live connection. */
export function whenThere(title: string, wait = 4000): Promise<Recipe | undefined> {
	const find = () => findRecipe(title, store.getState().data);
	return new Promise((resolve) => {
		const done = () => {
			clearTimeout(timer);
			stop();
			resolve(find());
		};
		const timer = setTimeout(done, wait);
		const stop = store.subscribe(() => find() && done());
		if (find()) done();
	});
}
