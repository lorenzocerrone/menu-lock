import { describe, expect, it } from "vitest";
import { addMeal, fixtureData, recipeFile } from "../lib/fixtures";
import { NO_OWN } from "../lib/own";
import { EMPTY_PLAN } from "../lib/plan";
import {
	loadOwn,
	loadShown,
	loadStored,
	OWN_KEY,
	saveOwn,
	saveShown,
	saveStored,
	storageKey,
} from "./storage";

const TODAY = "2026-10-25";
const { dictionary } = fixtureData([recipeFile("r", 1, [{ ingredient: "salt" }])]);

/** A stand-in for localStorage. */
function fakeStorage(initial: Record<string, string> = {}) {
	const items = new Map(Object.entries(initial));
	return {
		items,
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => void items.set(key, value),
	};
}

const refusing = {
	getItem: (): string | null => {
		throw new Error("refused");
	},
	setItem: (): void => {
		throw new Error("quota");
	},
};

describe("storageKey", () => {
	it("is menu-lock.state for the live app", () => {
		expect(storageKey(undefined)).toBe("menu-lock.state");
		expect(storageKey("")).toBe("menu-lock.state");
	});

	it("is separate for a pull-request preview", () => {
		expect(storageKey("pr-12")).toBe("menu-lock.pr-12.state");
	});
});

describe("the household a phone shows", () => {
	it("is the first one, under the keys phones had before there were several", () => {
		expect(loadShown(null)).toBe("home");
		expect(loadShown(refusing)).toBe("home");
		for (const kept of ["", "{}", "Mill Street"])
			expect(loadShown(fakeStorage({ "menu-lock.household": kept }))).toBe("home");
		expect(storageKey(undefined, "home")).toBe("menu-lock.state");
	});

	it("is remembered, and has keys of its own", () => {
		const storage = fakeStorage();
		expect(saveShown(storage as unknown as Storage, "mill")).toBe(true);
		expect(loadShown(storage)).toBe("mill");
		expect(storageKey(undefined, "mill")).toBe("menu-lock.in.mill.state");
		expect(storageKey("pr-12", "mill")).toBe("menu-lock.pr-12.in.mill.state");
	});

	it("says when it can't be remembered", () => {
		expect(saveShown(refusing as unknown as Storage, "mill")).toBe(false);
		expect(saveShown(null, "mill")).toBe(false);
	});
});

describe("stored state", () => {
	const state = {
		plan: addMeal(EMPTY_PLAN, "2026-10-26", "dal"),
		grocery: {
			ticks: { onion: { total: 250 } },
			range: { days: 3 },
		},
		waiting: [],
		purchases: [],
	};

	it("saves and loads under its key", () => {
		const storage = fakeStorage();
		saveStored(storage, state, "menu-lock.state");
		expect([...storage.items.keys()]).toEqual(["menu-lock.state"]);
		expect(loadStored(storage, TODAY, dictionary, "menu-lock.state")).toEqual(state);
		expect(loadStored(storage, TODAY, dictionary, "menu-lock.pr-12.state")).toBeNull();
	});

	it("survives storage that is missing or refuses", () => {
		expect(loadStored(null, TODAY, dictionary)).toBeNull();
		expect(loadStored(refusing, TODAY, dictionary)).toBeNull();
		expect(() => saveStored(refusing, state)).not.toThrow();
		expect(() => saveStored(null, state)).not.toThrow();
		expect(
			loadStored(
				fakeStorage({ "menu-lock.state": "garbage" }),
				TODAY,
				dictionary,
				"menu-lock.state",
			),
		).toBeNull();
	});
});

describe("the household's own recipes", () => {
	it("are kept as they came, under a key of their own", () => {
		const storage = fakeStorage();
		const own = { rev: "1.2.3", recipes: [{ id: "dal", new: "field" }], ingredients: {} };
		saveOwn(storage, own);
		expect([...storage.items.keys()]).toEqual(["menu-lock.recipes"]);
		expect(loadOwn(storage)).toEqual(own);
	});

	it("are none when there is nothing, or nothing readable", () => {
		for (const storage of [null, refusing, fakeStorage(), fakeStorage({ [OWN_KEY]: "{ oops" })])
			expect(loadOwn(storage)).toBe(NO_OWN);
		expect(() => saveOwn(refusing, NO_OWN)).not.toThrow();
	});
});
