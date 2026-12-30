/**
 * Who belongs to the household: a list kept by hand as a private setting in
 * Cloudflare (`PEOPLE`; the README says how), read by the server only.
 *
 *     { "people": [
 *         { "id": "ada", "name": "Ada Lovelace", "emails": ["ada@example.com"], "household": "home" }
 *     ] }
 *
 * What is stored uses the id, never the email or the name, so both can change.
 * A mistake shuts out only the person it is about, unless the JSON itself is
 * broken, and is told by its place in the list, never by an email.
 */
import { z } from "zod";
import { formatNotListed } from "./format";
import type { Names } from "./hearts";

const personSchema = z.object({
	id: z
		.string()
		.regex(/^[a-z][a-z0-9-]{0,19}$/)
		.describe("What is stored for this person. Never changes, and is never given to someone else."),
	name: z.string().trim().min(1).max(40).describe("What is shown. Can change."),
	emails: z
		.array(z.string().regex(/^[^\s@]+@[^\s@]+$/))
		.min(1)
		.describe("The addresses this person signs in with. Can change."),
	// Another word would open an empty household.
	household: z.literal("home").describe("The only household there is, for now."),
});
/** For editors and whoever writes the list (`npm run schema`). */
export const peopleSchema = z.object({
	$schema: z.string().optional(),
	people: z.array(personSchema),
});
/** One entry at a time is checked, so that one mistake doesn't spoil the rest. */
const listSchema = z.object({ people: z.array(z.unknown()) });

export type Person = Omit<z.infer<typeof personSchema>, "emails">;
export type People = {
	/** By email; `null` when two people have the same one. */
	byEmail: ReadonlyMap<string, Person | null>;
	/** The entries with a mistake, counted from 1, and what it is (without what was written there). */
	mistakes: { entry: number; what: string }[];
	/** There is no list, or all of it is unreadable. */
	none: "missing" | "unreadable" | null;
};

const nobody = (none: "missing" | "unreadable"): People => ({
	byEmail: new Map(),
	mistakes: [],
	none,
});
const same = (email: string) => email.trim().normalize("NFC").toLowerCase();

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

	const mistakes: People["mistakes"] = [];
	const good: { entry: number; person: z.infer<typeof personSchema> }[] = [];
	list.data.people.forEach((one, i) => {
		const read = personSchema.safeParse(one);
		if (read.success) good.push({ entry: i + 1, person: read.data });
		else {
			const fields = read.error.issues.map(({ path }) => path[0] ?? "the entry");
			mistakes.push({ entry: i + 1, what: `check ${[...new Set(fields)].join(", ")}` });
		}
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
	return { byEmail, mistakes, none: null };
}

/** The person who signed in with `email`, or what to tell them when the list doesn't say. */
export function whoIs(email: string, people: People): Person | { refused: string } {
	const person = people.byEmail.get(same(email));
	if (person) return person;
	const why = people.none ?? (person === null ? "unclear" : "unlisted");
	const entries = [...new Set(people.mistakes.map(({ entry }) => entry))];
	return { refused: formatNotListed(email, why, entries) };
}

/** What to show for someone's id: their name, or the id when they have left. */
export function nameOf(id: string, people: People): string {
	return [...people.byEmail.values()].find((person) => person?.id === id)?.name ?? id;
}

/** What everyone on the list is called, by id. */
export function namesOf(people: People): Names {
	return Object.fromEntries(
		[...people.byEmail.values()].flatMap((person) => (person ? [[person.id, person.name]] : [])),
	);
}

/** Whether anyone on the list has this id. */
export function isListed(id: unknown, people: People): boolean {
	return [...people.byEmail.values()].some((person) => person !== null && person.id === id);
}
