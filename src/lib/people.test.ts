import { describe, expect, it } from "vitest";
import { isListed, readPeople, whoIs } from "./people";

const ADA = "ada@example.com ada home";
const GRACE = "grace@example.com grace home";
const who = (email: string, text?: string) => whoIs(email, readPeople(text));
const refusal = (email: string, text?: string) => {
	const answer = who(email, text);
	return "refused" in answer ? answer.refused : null;
};

describe("the list of people", () => {
	it("names a person, one per line or between commas", () => {
		const grace = { name: "grace", household: "home" };
		for (const text of [
			`${ADA}, ${GRACE}`,
			`${ADA}\n${GRACE}`,
			`\r\n  ${ADA},\r\n\r\n\tgrace@example.com   grace\thome ,`,
		])
			expect(who("grace@example.com", text)).toEqual(grace);
	});

	it("doesn't mind capitals, and takes names with accents", () => {
		expect(who("Ada@Example.com", "ADA@example.com Ada Home")).toEqual({
			name: "ada",
			household: "home",
		});
		expect(who("jose@example.com", "jose@example.com Jose\u0301 home")).toMatchObject({
			name: "jos\u00e9",
		});
	});

	it("tells someone who isn't on it, by their own address only", () => {
		const said = refusal("eve@example.com", `${ADA}, ${GRACE}`);
		expect(said).toContain("signed in as eve@example.com");
		expect(said).toContain("not on this household's list");
		expect(said).not.toMatch(/ada|grace|can't be read/);
	});

	it("lets nobody in when it is missing or empty", () => {
		for (const text of [undefined, "", " \n , "])
			expect(refusal("ada@example.com", text)).toContain("is missing");
	});

	it("leaves out only the entries with a mistake, and says which without the email", () => {
		for (const wrong of [
			"grace@example.com grace",
			"grace@example.com home",
			"grace@example.com grace hmoe", // would open an empty household
			"grace@example.com grace hopper home",
			"grace.example.com grace home",
			"grace@example.com 7 home",
			'{"grace@example.com":"grace"}',
		]) {
			const text = `${ADA}, ${wrong}`;
			expect(who("ada@example.com", text)).toMatchObject({ name: "ada" });
			expect(refusal("grace@example.com", text)).toContain("(Entry 2 of the list can't be read.)");
			expect(refusal("eve@example.com", text)).not.toContain("grace");
		}
		expect(refusal("eve@example.com", `nonsense, ${ADA}, more`)).toContain("Entries 1, 3 of");
	});

	it("refuses an email with two names, and takes one name with two emails", () => {
		const twice = `${ADA}, ada@example.com lovelace home, ${ADA}, ${GRACE}`;
		expect(refusal("ada@example.com", twice)).toContain("two names");
		expect(who("grace@example.com", twice)).toMatchObject({ name: "grace" });
		expect(who("ada@example.com", `${ADA}, ${ADA}`)).toMatchObject({ name: "ada" });
		expect(who("ada@new.example", `${ADA}, ada@new.example ada home`)).toMatchObject({
			name: "ada",
		});
	});

	it("says whether a name is still on it", () => {
		const people = readPeople(`${ADA}, eve@example.com eve home, eve@example.com other home`);
		expect(isListed("ada", people)).toBe(true);
		for (const name of ["grace", "eve", undefined, null])
			expect(isListed(name, people)).toBe(false);
	});
});
