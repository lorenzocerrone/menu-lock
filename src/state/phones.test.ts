/**
 * Three phones and a server, at random: changes with and without a connection,
 * lost answers, batches sent twice, the app closed and opened, midnight. However
 * they fall, the state stays valid, no meal is lost and all phones agree.
 * A failure names its seed: `run(<seed>, <gap>)` plays the same story again.
 */
import { expect, it } from "vitest";
import { addDays } from "../lib/dates";
import { fixtureData, recipeFile } from "../lib/fixtures";
import { allLines } from "../lib/grocery";
import { applyBatch, batchSchema, passed, type ServerMessage } from "../lib/household";
import { EMPTY_PLAN, entries, type Plan } from "../lib/plan";
import { readShared } from "../lib/readShared";
import { decodeStored, encodeStored, NOTHING_STORED } from "../lib/stored";
import { NO_TICKS } from "../lib/ticks";
import { type AppStore, createAppStore, groceryList } from "./store";

const d = (n: number) => addDays("2026-12-01", n);
const data = fixtureData([
	recipeFile("dal", 4, [{ ingredient: "onion", amount: 1 }, { ingredient: "salt" }]),
	recipeFile("tacos", 2, [
		{ ingredient: "onion", amount: 100, unit: "g" },
		{ ingredient: "lemon", amount: 1 },
	]),
	recipeFile("cake", 8, [{ ingredient: "egg", amount: 3 }]),
]);

/** Random numbers that are the same for the same seed (mulberry32). */
function random(seed: number): () => number {
	let a = seed;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const mealIds = (plan: Plan) => entries(plan).map((meal) => meal.id);

/** What worker/household.ts does, without the storing. */
function makeServer() {
	let rev = 0;
	let json = JSON.stringify({ plan: EMPTY_PLAN, ticks: NO_TICKS, purchases: [] });
	const seen = new Set<string>();
	const cooked: string[] = [];
	const state = (done?: string): ServerMessage => ({
		type: "state",
		rev,
		...JSON.parse(json),
		...(done === undefined ? {} : { done }),
	});
	const take = (raw: string): ServerMessage => {
		const { today, ...batch } = batchSchema.parse(JSON.parse(raw));
		if (!seen.has(batch.id) && !(batch.first && rev > 0)) {
			for (const { id } of passed(JSON.parse(json), batch, today, data)) cooked.push(id);
			const next = applyBatch(JSON.parse(json), batch, today, data);
			const ids = [...mealIds(next.plan), ...next.plan.extras.map((extra) => extra.id)];
			expect(new Set(ids).size).toBe(ids.length);
			json = JSON.stringify(next);
			// Whatever is stored can be read again, all of it. (What is cooked is stored apart.)
			const { cooking: _, ...rest } = next;
			expect(readShared(JSON.stringify(rest), data)).toEqual({ shared: rest, missing: [] });
			rev++;
			seen.add(batch.id);
		}
		return state(batch.id);
	};
	return { state, take, cooked, plan: (): Plan => JSON.parse(json).plan };
}

/** `gap`: how many days go by when some do. */
function run(seed: number, gap = 1): void {
	const chance = random(seed);
	const upTo = (n: number) => Math.floor(chance() * n);
	const pick = <T>(all: readonly T[]) => all[upTo(all.length)];
	let made = 0;
	const newId = () => `id-${++made}`;
	let today = 0;
	const server = makeServer();
	const added = new Set<string>();
	const removed = new Set<string>();
	const phones = Array.from({ length: 3 }, () => ({
		store: createAppStore(data, d(0), NOTHING_STORED, newId),
		online: chance() < 0.7,
	}));
	type Phone = (typeof phones)[number];

	const sync = ({ store }: Phone) => {
		store.getState().receive(server.state());
		for (const batch of store.getState().waiting) {
			const raw = JSON.stringify({ ...batch, today: store.getState().today });
			const answer = server.take(raw);
			if (chance() < 0.15) {
				if (chance() < 0.5) server.take(raw);
				return; // the answer got lost
			}
			store.getState().receive(answer);
		}
	};
	const reopen = (store: AppStore) => {
		const { base, waiting, grocery, today } = store.getState();
		const { plan, ticks, purchases } = base;
		const raw = encodeStored({
			plan,
			grocery: { ticks, range: grocery.range },
			waiting,
			purchases,
			...(base.cooking ? { cooking: base.cooking } : {}),
		});
		const stored = decodeStored(raw, today, data.dictionary, newId) ?? NOTHING_STORED;
		return createAppStore(data, today, stored, newId);
	};
	const change = ({ store }: Phone) => {
		const s = store.getState();
		const ids = mealIds(s.plan);
		const id = pick(ids);
		const what = chance();
		if (what < 0.3) {
			s.addMeal(addDays(s.today, upTo(5)), pick(["dal", "tacos", "cake"]) ?? "dal", 1 + upTo(8));
			for (const now of mealIds(store.getState().plan)) if (!ids.includes(now)) added.add(now);
		} else if (what < 0.4 && id) {
			removed.add(id);
			s.removeMeal(id);
		} else if (what < 0.55 && id) {
			s.moveMeal(id, addDays(s.today, upTo(5)), chance() < 0.5 ? undefined : upTo(3));
		} else if (what < 0.62 && id) s.setServings(id, 1 + upTo(9));
		else if (what < 0.7 && id) s.changeMeal(id, { kind: "skip", key: "onion" });
		else if (what < 0.78) s.addExtra({ kind: "custom", name: "Glue", quantity: null });
		else if (what < 0.97) {
			const line = pick(allLines(groceryList(s, data)));
			if (!line) return;
			if (chance() < 0.2) return s.bringBack(line);
			const undo = s.clearLine(line, chance() < 0.5 ? "bought" : "have");
			if (undo && chance() < 0.3) undo();
		} else {
			for (const id of ids) removed.add(id);
			s.clearPlan("meals");
		}
	};

	const cook = ({ store }: Phone) => {
		const s = store.getState();
		const what = chance();
		if (what < 0.3) s.startCooking(pick(["dal", "tacos"]) ?? "dal", 1 + upTo(8));
		else if (what < 0.4) s.goToStep(upTo(5));
		else if (what < 0.6) s.markStep(1 + upTo(4), chance() < 0.7);
		else if (what < 0.8) s.startTimer(pick(["Rice", "Oven"]) ?? "Rice", upTo(9), 0);
		else if (what < 0.9) s.clearTimer("Rice");
		else s.finishCooking();
	};

	for (let step = 0; step < 60; step++) {
		const phone = pick(phones) as Phone;
		if (chance() < 0.04) today += gap;
		if (chance() < 0.5) phone.store.getState().setToday(d(today));
		if (chance() < 0.12) phone.online = !phone.online;
		if (chance() < 0.05) phone.store = reopen(phone.store);
		change(phone);
		if (chance() < 0.3) cook(phone);
		if (phone.online) sync(phone);
	}

	// Everyone is back online.
	for (const { store } of phones) store.getState().setToday(d(today));
	for (let i = 0; i < 50; i++) for (const phone of phones) sync(phone);
	const shown = phones.map(({ store }) => {
		store.getState().receive(server.state());
		const { plan, grocery, purchases, waiting, cooking } = store.getState();
		expect(waiting).toEqual([]);
		return { plan, ticks: grocery.ticks, purchases, cooking };
	});
	expect(shown[1]).toEqual(shown[0]);
	expect(shown[2]).toEqual(shown[0]);
	const wanted = [...added].filter((id) => !removed.has(id));
	const planned = mealIds(server.plan());
	const all = [...planned, ...server.cooked];
	expect(new Set(all).size).toBe(all.length); // none is both, or recorded twice
	if (gap === 1) expect(planned.sort()).toEqual(wanted.sort());
	// After weeks, a change can come too late for a meal; it is in the history then.
	else expect(all).toEqual(expect.arrayContaining(wanted));
}

/** Many stories; more than the usual five seconds on a slow machine. */
const SLOW = 30_000;

it.each([
	["days", 1],
	["weeks", 10],
])(
	"phones that come and go lose nothing and end up the same, as %s go by",
	(_, gap) => {
		for (let seed = 1; seed <= 150; seed++) {
			try {
				run(seed, gap);
			} catch (error) {
				throw new Error(`seed ${seed}`, { cause: error });
			}
		}
	},
	SLOW,
);
