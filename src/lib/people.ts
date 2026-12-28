/**
 * Who belongs to the household: a list kept by hand as a private setting in
 * Cloudflare (`PEOPLE`; the README says how), read by the server only.
 *
 *     ada@example.com ada home, grace@example.com grace home
 *
 * One person per line or between commas: email, short name, household. What is
 * stored uses the short name, never the email. A mistake shuts out only the
 * person it is about, and is told by its place in the list, never by its email.
 */
import { formatNotListed } from "./format";

/** The only household there is. Another word is a mistake: it would open an empty one. */
const HOUSEHOLDS = ["home"];

export type Person = { name: string; household: string };
export type People = {
	/** By email; `null` when the list gives one email two names. */
	byEmail: ReadonlyMap<string, Person | null>;
	/** The entries that can't be read, counted from 1. */
	unreadable: number[];
	/** Nothing is in the list at all. */
	empty: boolean;
};

const EMAIL = /^[^\s@]+@[^\s@]+$/;
const NAME = /^\p{L}[\p{L}\p{N}-]{0,19}$/u;

export function readPeople(text: string | undefined): People {
	const entries = (text ?? "")
		.normalize("NFC")
		.toLowerCase()
		.split(/[\n\r,]/)
		.map((entry) => entry.trim())
		.filter((entry) => entry !== "");
	const byEmail = new Map<string, Person | null>();
	const unreadable: number[] = [];
	for (const [i, entry] of entries.entries()) {
		const [email = "", name = "", household = "", ...rest] = entry.split(/\s+/);
		const good = EMAIL.test(email) && NAME.test(name) && HOUSEHOLDS.includes(household);
		if (!good || rest.length > 0) {
			unreadable.push(i + 1);
			continue;
		}
		const before = byEmail.get(email);
		const same = before === undefined || before?.name === name;
		byEmail.set(email, same ? { name, household } : null);
	}
	return { byEmail, unreadable, empty: entries.length === 0 };
}

/** The person who signed in with `email`, or what to tell them when the list doesn't say. */
export function whoIs(email: string, people: People): Person | { refused: string } {
	const person = people.byEmail.get(email.trim().normalize("NFC").toLowerCase());
	if (person) return person;
	const why = people.empty ? "empty" : person === null ? "unclear" : "unlisted";
	return { refused: formatNotListed(email, why, people.unreadable) };
}

/** Whether anyone on the list has this short name. */
export function isListed(name: unknown, people: People): boolean {
	return [...people.byEmail.values()].some((person) => person !== null && person.name === name);
}
