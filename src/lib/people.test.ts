import { describe, expect, it } from "vitest";
import { isListed, namesOf, readPeople, whoIs } from "./people";

const ADA = { id: "ada", name: "Ada Lovelace", emails: ["ada@example.com"], household: "home" };
const GRACE = { id: "grace", name: "Grace", emails: ["grace@example.com"], household: "home" };
const list = (...people: unknown[]) => JSON.stringify({ people });
const who = (email: string, text?: string) => whoIs(email, readPeople(text));
const refusal = (email: string, text?: string) => {
	const answer = who(email, text);
	return "refused" in answer ? answer.refused : null;
};
const ada = { id: "ada", name: "Ada Lovelace", household: "home" };

describe("the list of people", () => {
	it("knows a person by any of their emails, whatever the capitals", () => {
		const two = { ...ADA, emails: ["Ada@Example.com", "ada@new.example"] };
		const text = JSON.stringify({ $schema: "x", people: [two, GRACE], later: 1 }, null, 2);
		for (const email of ["ada@example.com", "ADA@new.example"])
			expect(who(email, text)).toEqual(ada);
	});

	it("tells someone who isn't on it, by their own address only", () => {
		const said = refusal("eve@example.com", list(ADA, GRACE));
		expect(said).toContain("signed in as eve@example.com");
		expect(said).toContain("not on this household's list");
		expect(said).not.toMatch(/ada|grace|mistake/i);
	});

	it("lets nobody in when it is missing, empty or not a list", () => {
		for (const text of [undefined, "", " \n ", list()])
			expect(refusal("ada@example.com", text)).toContain("is missing");
		for (const text of [
			`${list(ADA)},`,
			"ada",
			"[]",
			"null",
			'{"people":{}}',
			list(ADA).replace('"', "“"),
		])
			expect(refusal("ada@example.com", text)).toContain("can't be read");
	});

	it("leaves out only the entries with a mistake, and says which without what they say", () => {
		for (const [wrong, field] of [
			[{ ...GRACE, id: "Grace H" }, "id"],
			[{ ...GRACE, name: " " }, "name"],
			[{ ...GRACE, emails: [] }, "emails"],
			[{ ...GRACE, emails: ["grace.example.com"] }, "emails"],
			[{ ...GRACE, emails: "grace@example.com" }, "emails"],
			[{ ...GRACE, household: "hmoe" }, "household"], // would open an empty one
			["grace@example.com", "the entry"],
		] as const) {
			const text = list(ADA, wrong);
			expect(who("ada@example.com", text)).toEqual(ada);
			expect(refusal("grace@example.com", text)).toContain("(There is a mistake in entry 2");
			expect(refusal("eve@example.com", text)).not.toContain("grace");
			expect(readPeople(text).mistakes).toEqual([{ entry: 2, what: `check ${field}` }]);
		}
		expect(refusal("eve@example.com", list(1, ADA, 2))).toContain("entries 1, 3");
	});

	it("refuses two people with one id, and an email that two people have", () => {
		const twin = { ...GRACE, id: "ada" };
		for (const email of ["ada@example.com", "grace@example.com"])
			expect(refusal(email, list(ADA, twin))).toContain("entries 1, 2");
		const shared = list(ADA, { ...GRACE, emails: ["ada@example.com", "grace@example.com"] });
		expect(refusal("ada@example.com", shared)).toContain("two people");
		expect(who("grace@example.com", shared)).toMatchObject({ id: "grace" });
	});

	it("says whether an id is still on it", () => {
		const people = readPeople(
			list(
				ADA,
				{ ...GRACE, emails: ["x@example.com"] },
				{ ...GRACE, id: "eve", emails: ["x@example.com"] },
			),
		);
		expect(isListed("ada", people)).toBe(true);
		for (const id of ["grace", "eve", undefined, null]) expect(isListed(id, people)).toBe(false);
	});

	it("says what everyone is called, and no email", () => {
		const names = namesOf(readPeople(list(ADA, GRACE)));
		expect(Object.keys(names)).toEqual(["ada", "grace"]);
		expect(names.ada).toBe(ada.name);
		expect(JSON.stringify(names)).not.toContain("@");
	});
});
