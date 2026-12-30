import { useState } from "react";

/** The last value that wasn't `null`: what a sheet goes on showing while it slides away. */
export function useLast<T>(value: T | null): T | null {
	const [last, setLast] = useState(value);
	if (value !== null && value !== last) setLast(value);
	return value ?? last;
}
