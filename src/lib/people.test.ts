import { describe, expect, it } from "vitest";
import { householdOf, isMember, nameOf, namesOf, readPeople, whoIs } from "./people";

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
		expect(said).toContain("not on the list of people");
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
			const what =
				field === "household" ? "its household is not among the households" : `check ${field}`;
			expect(readPeople(text).mistakes).toEqual([{ entry: 2, what }]);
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

	it("says whether someone is still in a household", () => {
		const people = readPeople(
			list(
				ADA,
				{ ...GRACE, emails: ["x@example.com"] },
				{ ...GRACE, id: "eve", emails: ["x@example.com"] },
			),
		);
		expect(isMember("ada", "home", people)).toBe(true);
		for (const id of ["grace", "eve", undefined, null])
			expect(isMember(id, "home", people)).toBe(false);
	});

	it("says what everyone is called, and no email", () => {
		const names = namesOf("home", readPeople(list(ADA, GRACE)));
		expect(Object.keys(names)).toEqual(["ada", "grace"]);
		expect(names.ada).toBe(ada.name);
		expect(JSON.stringify(names)).not.toContain("@");
	});
});

describe("the households on the list", () => {
	const MILL = { id: "mill", name: "Mill Street", time_zone: "Europe/London" };
	const EVE = { id: "eve", name: "Eve", emails: ["eve@example.com"], household: "mill" };
	const both = (households: unknown, ...people: unknown[]) =>
		JSON.stringify({ households, people });

	it("puts each person in theirs, and tells it nothing of the others", () => {
		const text = both([MILL], ADA, GRACE, EVE);
		expect(who("eve@example.com", text)).toEqual({ id: "eve", name: "Eve", household: "mill" });
		expect(who("ada@example.com", text)).toEqual(ada);
		const people = readPeople(text);
		expect(namesOf("mill", people)).toEqual({ eve: "Eve" });
		expect(namesOf("home", people)).toEqual({ ada: ada.name, grace: "Grace" });
		expect(isMember("ada", "mill", people)).toBe(false);
		expect(nameOf("eve", "mill", people)).toBe("Eve");
		expect(nameOf("eve", "home", people)).toBe("eve"); // moved away: only the id is left
		expect([...people.mistakes, ...people.householdMistakes]).toEqual([]);
	});

	it("says what each is called and where it is; home needs no entry, but can have one", () => {
		const home = { id: "home", name: "Ours", time_zone: "America/New_York" };
		const zurich = { id: "home", name: "Home", timeZone: "Europe/Zurich" };
		expect(householdOf("home", readPeople(list(ADA)))).toEqual(zurich);
		const named = readPeople(both([MILL, home], ADA));
		expect(householdOf("home", named)).toEqual({
			...zurich,
			name: "Ours",
			timeZone: home.time_zone,
		});
		expect(householdOf("mill", named).timeZone).toBe("Europe/London");
	});

	it("shuts out who is in one with a mistake, and never who is at home", () => {
		for (const [households, mistakes] of [
			[[], []],
			[[{ ...MILL, id: "Mill" }], [{ entry: 1, what: "check id" }]],
			[[{ ...MILL, name: "" }], [{ entry: 1, what: "check name" }]],
			[[{ ...MILL, time_zone: "London" }], [{ entry: 1, what: "check time_zone" }]],
			[{ mill: MILL }, [{ entry: 1, what: "check the entry" }]],
			[[MILL, MILL], [1, 2].map((entry) => ({ entry, what: "another entry has the same id" }))],
			[[{ id: "home" }], [{ entry: 1, what: "check name, time_zone" }]],
		] as const) {
			const text = both(households, ADA, EVE);
			expect(readPeople(text).householdMistakes).toEqual(mistakes);
			expect(refusal("eve@example.com", text)).toContain("a mistake in entry 2");
			expect(who("ada@example.com", text)).toEqual(ada);
			expect(householdOf("home", readPeople(text)).timeZone).toBe("Europe/Zurich");
		}
	});

	it("refuses one id or one email in two households", () => {
		const twin = both([MILL], ADA, { ...EVE, id: "ada" });
		for (const email of ["ada@example.com", "eve@example.com"])
			expect(refusal(email, twin)).toContain("entries 1, 2");
		expect(refusal("ada@example.com", both([MILL], ADA, { ...EVE, emails: ADA.emails }))).toContain(
			"two people",
		);
	});
});
