/**
 * Who in the household likes which recipe (docs/ROADMAP.md, step F): a heart, on or off,
 * per person. People are named by their id (people.ts), which stays when a name changes.
 */

/** By recipe, the ids of who likes it, sorted. A recipe that nobody likes isn't there. */
export type Hearts = Readonly<Record<string, readonly string[]>>;
/** What each person is called, by id: only those who belong to the household now. */
export type Names = Readonly<Record<string, string>>;

export const NO_HEARTS: Hearts = {};

export function hasHeart(hearts: Hearts, recipe: string, person: string): boolean {
	return hearts[recipe]?.includes(person) ?? false;
}

/** With that heart on or off; the same hearts when it was already. */
export function withHeart(hearts: Hearts, recipe: string, person: string, on: boolean): Hearts {
	if (hasHeart(hearts, recipe, person) === on) return hearts;
	const { [recipe]: before = [], ...others } = hearts;
	const now = on ? [...before, person].sort() : before.filter((id) => id !== person);
	return now.length > 0 ? { ...others, [recipe]: now } : others;
}

/** Everyone in the household by name, with whose phone it is first. */
export function membersOf(
	names: Names,
	you: string | null,
): { id: string; name: string; you: boolean }[] {
	return Object.entries(names)
		.map(([id, name]) => ({ id, name, you: id === you }))
		.sort((a, b) => Number(b.you) - Number(a.you) || a.name.localeCompare(b.name));
}

/** The names of who likes a recipe. Someone who has left the household isn't among them. */
export function likedBy(hearts: Hearts, recipe: string, names: Names): string[] {
	return (hearts[recipe] ?? []).flatMap((id) => names[id] ?? []);
}
