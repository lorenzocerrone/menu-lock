/**
 * A name for a meal or an extra that no other will ever have, even one added at
 * the same moment on another phone: 64 random bits. (`crypto.randomUUID` is
 * missing on plain http, where a phone opens the dev server.)
 */
export function newId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(8));
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
