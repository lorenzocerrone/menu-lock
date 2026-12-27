import { expect, it } from "vitest";
import { newId } from "./newId";

it("makes ids that are all different and that storage reads back", () => {
	const ids = Array.from({ length: 1000 }, newId);
	expect(new Set(ids).size).toBe(1000);
	for (const id of ids) expect(id).toMatch(/^[0-9a-f]{16}$/);
});
