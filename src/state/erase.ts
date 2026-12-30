/** Starting over, for everyone, and how much history there is: both asked of the server, never kept here. */
import { useEffect, useState } from "react";
import type { Erase } from "../lib/household";
import { toast } from "../ui/toast";
import { post } from "./post";
import { checkSession } from "./session";

/** What is left arrives over the live connection. Says so when it can't. */
export async function erase(what: Erase): Promise<boolean> {
	const how = await post("erase", { erase: what }, fetch);
	if (how === "saved") return true;
	toast(how === "refused" ? "Nothing was erased" : "Nothing erased: no connection");
	void checkSession(); // it says when the shared plan can't be read
	return false;
}

export type HistorySize = { cooked: number; bought: number };

/** `null` when there is no telling. */
export async function askHistorySize(fetcher: typeof fetch): Promise<HistorySize | null> {
	const count = async (what: string) => {
		const url = `${import.meta.env.BASE_URL}api/${what}`;
		const response = await fetcher(url, { cache: "no-store", redirect: "manual" });
		const all: unknown = response.ok ? await response.json() : null;
		if (!Array.isArray(all)) throw new Error("no list");
		return all.length;
	};
	try {
		const [cooked, bought] = await Promise.all([count("history"), count("purchases")]);
		return { cooked, bought };
	} catch {
		return null;
	}
}

/** Asked again each time it is `wanted`. */
export function useHistorySize(wanted: boolean): HistorySize | null {
	const [size, setSize] = useState<HistorySize | null>(null);
	useEffect(() => {
		if (!wanted) return;
		let gone = false;
		void askHistorySize(fetch).then((now) => {
			if (!gone) setSize(now);
		});
		return () => {
			gone = true;
		};
	}, [wanted]);
	return size;
}
