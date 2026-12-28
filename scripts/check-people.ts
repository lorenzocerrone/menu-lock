/**
 * Check a list of people before it goes into Cloudflare, by the server's own
 * rules: `npm run people` reads people.json (which git ignores), or another
 * file given after `--`. Says who is on it, never their emails.
 */
import { readFileSync } from "node:fs";
import { readPeople } from "../src/lib/people";

const file = process.argv[2] ?? "people.json";
const { byEmail, mistakes, none } = readPeople(readFileSync(file, "utf8"));
if (none === "missing") console.error("Nobody is on the list.");
if (none === "unreadable")
	console.error(
		'Not a list: is it valid JSON, with "people" at the top? Look for a missing comma or curly quotes.',
	);
for (const { entry, what } of mistakes) console.error(`Entry ${entry}: ${what}.`);
const people = new Map([...byEmail.values()].flatMap((p) => (p ? [[p.id, p] as const] : [])));
for (const { id, name, household } of people.values()) console.log(`${id}: ${name}, ${household}`);
if (none || mistakes.length > 0) process.exitCode = 1;
else console.log("Good: this can go into Cloudflare.");
