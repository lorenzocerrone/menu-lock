import { expect, it } from "vitest";
import { startForm } from "../lib/recipeForm";
import { keepDraft, loadDraft } from "./draft";

const base = {
	id: "dal",
	title: "Dal",
	author: "Ada",
	servings: 2,
	ingredients: [{ ingredient: "salt" }],
	steps: ["Cook."],
};

it("keeps a form per recipe until it is saved, and does without a storage", () => {
	const kept = new Map<string, string>();
	const storage = {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => void kept.set(key, value),
		removeItem: (key: string) => void kept.delete(key),
	} as Storage;
	const draft = { version: 1, base, form: { ...startForm(base), title: "Our d" } };
	keepDraft("dal", draft, storage);
	expect(loadDraft("dal", storage)).toEqual(draft);
	expect(loadDraft("hummus", storage)).toBeNull();
	kept.set("menu-lock.draft.hummus", "{");
	expect(loadDraft("hummus", storage)).toBeNull();
	keepDraft("dal", null, storage);
	expect(loadDraft("dal", storage)).toBeNull();
	keepDraft("dal", draft, null);
	expect(loadDraft("dal", null)).toBeNull();
});
