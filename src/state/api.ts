/** Where the app asks the server for something: always about the household on its screen (worker/handle.ts). */
import { SHOWING } from "../lib/household";
import { SHOWN } from "./storage";

export function api(what: string, params: Record<string, string> = {}): string {
	const query = new URLSearchParams({ [SHOWING]: SHOWN, ...params });
	return `${import.meta.env.BASE_URL}api/${what}?${query}`;
}
