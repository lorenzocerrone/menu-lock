/**
 * Who belongs to which household: a list kept by hand as a private setting in
 * Cloudflare (`PEOPLE`; the README says how), read by the server only.
 *
 *     { "households": [
 *         { "id": "mill", "name": "Mill Street", "time_zone": "Europe/London" }
 *       ],
 *       "people": [
 *         { "id": "ada", "name": "Ada Lovelace", "emails": ["ada@example.com"], "household": "home" },
 *         { "id": "eve", "name": "Eve", "emails": ["eve@example.com"], "household": "mill" }
 *     ] }
 *
 * What is stored uses the ids, never an email or a name, so those can change. Everyone is in
 * exactly one household, and it has to be among the `households`: a typo would otherwise open an
 * empty one. Only "home" needs no entry, as it was there before there were several.
 * A mistake shuts out only the person it is about, unless the JSON itself is
 * broken, and is told by its place in the list, never by an email.
 */
import { z } from "zod";
import { isTimeZone } from "./dates";
import { formatNotListed } from "./format";
import type { Names } from "./hearts";

/** The household that was there first. What doesn't say which household it is about is about this one. */
export const HOME = "home";

const idSchema = z.string().regex(/^[a-z][a-z0-9-]{0,19}$/);
const nameSchema = z.string().trim().min(1).max(40);

const householdSchema = z.object({
	id: idSchema.describe(
		"What its data is stored under. Never shown, never changes, and is never given to another household.",
	),
	name: nameSchema.describe("What is shown. Can change."),
	time_zone: z
		.string()
		.refine(isTimeZone)
		.describe('Where it is, such as "Europe/Zurich": which day it is when someone asks an AI app.'),
});
const personSchema = z.object({
	id: idSchema.describe(
		"What is stored for this person. Never changes, and is never given to someone else.",
	),
	name: nameSchema.describe("What is shown. Can change."),
	emails: z
		.array(z.string().regex(/^[^\s@]+@[^\s@]+$/))
		.min(1)
		.describe("The addresses this person signs in with. Can change."),
	household: idSchema.describe('The id of one of the households; "home" needs no entry there.'),
});
/** For editors and whoever writes the list (`npm run schema`). */
export const peopleSchema = z.object({
	$schema: z.string().optional(),
	households: z.array(householdSchema).optional(),
	people: z.array(personSchema),
});
/** One entry at a time is checked, so that one mistake doesn't spoil the rest. */
const listSchema = z.object({
	households: z.array(z.unknown()).optional().catch([null]), // no list: a mistake in it
	people: z.array(z.unknown()),
});

export type Person = Omit<z.infer<typeof personSchema>, "emails">;
/** A household as the list has it. */
export type HouseholdInfo = { id: string; name: string; timeZone: string };
type Mistake = { entry: number; what: string };
export type People = {
	/** By email; `null` when two people have the same one. */
	byEmail: ReadonlyMap<string, Person | null>;
	/** The entries with a mistake, counted from 1, and what it is (without what was written there). */
	mistakes: Mistake[];
	/** Those that people can be in, by id: "home", and the ones listed without a mistake. */
	households: ReadonlyMap<string, HouseholdInfo>;
	/** The same as `mistakes`, for the list of households. */
	householdMistakes: Mistake[];
	/** There is no list, or all of it is unreadable. */
	none: "missing" | "unreadable" | null;
};

const AT_HOME: HouseholdInfo = { id: HOME, name: "Home", timeZone: "Europe/Zurich" };

const nobody = (none: "missing" | "unreadable"): People => ({
	byEmail: new Map(),
	mistakes: [],
	households: new Map([[HOME, AT_HOME]]),
	householdMistakes: [],
	none,
});
const same = (email: string) => email.trim().normalize("NFC").toLowerCase();

/** Which fields of an entry are wrong, without what they say. */
const wrong = ({ issues }: z.ZodError) =>
	`check ${[...new Set(issues.map(({ path }) => path[0] ?? "the entry"))].join(", ")}`;

/** A mistake shuts out the people of that household, but never those of "home". */
function readHouseholds(
	list: readonly unknown[],
): Pick<People, "households" | "householdMistakes"> {
	const households = new Map([[HOME, AT_HOME]]);
	const householdMistakes: Mistake[] = [];
	const read = list.map((one) => householdSchema.safeParse(one));
	read.forEach((one, i) => {
		const twin = read.some((other, j) => j !== i && other.data && other.data.id === one.data?.id);
		if (!one.success) householdMistakes.push({ entry: i + 1, what: wrong(one.error) });
		else if (twin) householdMistakes.push({ entry: i + 1, what: "another entry has the same id" });
		else {
			const { id, name, time_zone: timeZone } = one.data;
			households.set(id, { id, name, timeZone });
		}
	});
	return { households, householdMistakes };
}

export function readPeople(text: string | undefined): People {
	if (!text?.trim()) return nobody("missing");
	let json: unknown;
	try {
		json = JSON.parse(text);
	} catch {
		return nobody("unreadable");
	}
	const list = listSchema.safeParse(json);
	if (!list.success) return nobody("unreadable");
	if (list.data.people.length === 0) return nobody("missing");

	const { households, householdMistakes } = readHouseholds(list.data.households ?? []);
	const mistakes: Mistake[] = [];
	const good: { entry: number; person: z.infer<typeof personSchema> }[] = [];
	list.data.people.forEach((one, i) => {
		const read = personSchema.safeParse(one);
		if (!read.success) mistakes.push({ entry: i + 1, what: wrong(read.error) });
		else if (!households.has(read.data.household))
			mistakes.push({ entry: i + 1, what: "its household is not among the households" });
		else good.push({ entry: i + 1, person: read.data });
	});
	const byEmail = new Map<string, Person | null>();
	for (const { entry, person } of good) {
		// Who is it, then? Neither: what they do would be stored as the other's.
		if (good.some((other) => other.entry !== entry && other.person.id === person.id)) {
			mistakes.push({ entry, what: "another entry has the same id" });
			continue;
		}
		const { emails, ...rest } = person;
		for (const email of new Set(emails.map(same))) {
			if (byEmail.has(email)) mistakes.push({ entry, what: "another entry has the same email" });
			byEmail.set(email, byEmail.has(email) ? null : rest);
		}
	}
	mistakes.sort((a, b) => a.entry - b.entry);
	return { byEmail, mistakes, households, householdMistakes, none: null };
}

/** The person who signed in with `email`, or what to tell them when the list doesn't say. */
export function whoIs(email: string, people: People): Person | { refused: string } {
	const person = people.byEmail.get(same(email));
	if (person) return person;
	const why = people.none ?? (person === null ? "unclear" : "unlisted");
	const entries = [...new Set(people.mistakes.map(({ entry }) => entry))];
	return { refused: formatNotListed(email, why, entries) };
}

/** What the list says of a household; its people get nothing when it isn't there. */
export function householdOf(id: string, people: People): HouseholdInfo {
	return people.households.get(id) ?? { ...AT_HOME, id, name: id };
}

const membersOf = (household: string, people: People): Person[] =>
	[...people.byEmail.values()].flatMap((one) => (one?.household === household ? one : []));

/** What to show for someone's id: their name, or the id when they aren't in this household any more. */
export function nameOf(id: string, household: string, people: People): string {
	return membersOf(household, people).find((person) => person.id === id)?.name ?? id;
}

/** What everyone in a household is called, by id. */
export function namesOf(household: string, people: People): Names {
	return Object.fromEntries(membersOf(household, people).map(({ id, name }) => [id, name]));
}

/** Whether someone with this id is in this household. */
export function isMember(id: unknown, household: string, people: People): boolean {
	return membersOf(household, people).some((person) => person.id === id);
}
