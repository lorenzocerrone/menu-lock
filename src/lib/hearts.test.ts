import { describe, expect, it } from "vitest";
import { hasHeart, likedBy, NO_HEARTS, withHeart } from "./hearts";

describe("hearts", () => {
	const both = withHeart(withHeart(NO_HEARTS, "dal", "bob", true), "dal", "ada", true);

	it("are per person, and gone when the last one is", () => {
		expect(both).toEqual({ dal: ["ada", "bob"] });
		expect(hasHeart(both, "dal", "ada")).toBe(true);
		expect(hasHeart(both, "tacos", "ada")).toBe(false);
		const one = withHeart(both, "dal", "ada", false);
		expect(one).toEqual({ dal: ["bob"] });
		expect(withHeart(one, "dal", "bob", false)).toEqual({});
	});

	it("stay the same object when nothing changes", () => {
		expect(withHeart(both, "dal", "ada", true)).toBe(both);
		expect(withHeart(both, "tacos", "ada", false)).toBe(both);
	});

	it("are shown by name, without anyone who has left", () => {
		expect(likedBy(both, "dal", { ada: "Ada", bob: "Bob" })).toEqual(["Ada", "Bob"]);
		expect(likedBy(both, "dal", { bob: "Robert" })).toEqual(["Robert"]);
		expect(likedBy(both, "tacos", { ada: "Ada" })).toEqual([]);
	});
});
