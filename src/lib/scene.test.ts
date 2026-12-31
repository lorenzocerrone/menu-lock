import { describe, expect, it } from "vitest";
import { DATA } from "../dataset";
import { sceneOf, tellingFoods } from "./scene";

const tool = (text: string) => sceneOf({ text }).tool;

describe("sceneOf", () => {
	it("draws the tool that the step names", () => {
		expect(sceneOf({ text: "Boil the pasta.", tools: ["pot"] })).toMatchObject({
			tool: "pot",
			hot: true,
		});
		expect(sceneOf({ text: "Beat the eggs.", tools: ["bowl", "mixer"] }).tool).toBe("mixer");
	});

	it("draws the oven, the fridge or a clock for what happens there, whatever the dish is in", () => {
		expect(sceneOf({ text: "Bake.", tools: ["baking_dish"] }).tool).toBe("oven");
		expect(sceneOf({ text: "Chill, longer if you like.", tools: ["bowl"] }).tool).toBe("fridge");
		expect(sceneOf({ text: "Leave it to rest, then serve.", tools: ["pan"] }).tool).toBe("clock");
	});

	it("knows what is done by hand, and guesses the tool of a step that is only text", () => {
		expect(tool("Grate the parmesan.")).toBe("grater");
		expect(tool("Finely chop the onion.")).toBe("board");
		expect(tool("Simmer for an hour.")).toBe("pot");
		expect(tool("Fry the onion.")).toBe("pan");
		expect(tool("Whisk everything together.")).toBe("bowl");
		expect(tool("Enjoy.")).toBe("plate");
	});

	it("does not steam off the heat", () => {
		expect(sceneOf({ text: "Stir in the butter off the heat.", tools: ["pan"] }).hot).toBe(false);
	});

	it("shows at most three things, seasoning last", () => {
		const uses = ["salt", "egg", "olive_oil", "flour", "milk"].map((ingredient) => ({
			ingredient,
		}));
		expect(sceneOf({ text: "Mix.", uses }).foods).toEqual(["egg", "flour", "milk"]);
		expect(tellingFoods(["salt", "egg"], 5)).toEqual(["egg", "salt"]);
	});
});

describe("the recipes in the app", () => {
	it("each have a drawing of their own", () => {
		for (const recipe of DATA.recipes) expect(recipe.image).toBe(`${recipe.id}.svg`);
	});
});
