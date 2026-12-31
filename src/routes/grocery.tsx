import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { memo, useState } from "react";
import type { IsoDate } from "../lib/dates";
import {
	formatCleared,
	formatDay,
	formatDayShort,
	formatExtra,
	formatLeft,
	formatLineQuantity,
	formatRange,
	formatResolvedFrom,
	formatSources,
	formatSummary,
	formatText,
	formatToBuy,
} from "../lib/format";
import {
	arrange,
	type GroceryLine,
	progress,
	RANGE_PRESETS,
	rangeEnd,
	sameRange,
} from "../lib/grocery";
import { toBuy } from "../lib/needs";
import { day, type EntryId, isItem, plannedDates, type RecipeMeal } from "../lib/plan";
import { isTicked } from "../lib/ticks";
import { store, useApp, useGrocery, useNeeds } from "../state/app";
import { groceryList } from "../state/store";
import { FoodArt } from "../ui/Art";
import { Chip } from "../ui/Chip";
import { ExtraInput } from "../ui/ExtraInput";
import { MealSheet } from "../ui/MealSheet";
import { mealTitle } from "../ui/mealTitle";
import { stampSpring } from "../ui/motion";
import { PageTitle } from "../ui/PageTitle";
import { Roll } from "../ui/Roll";
import { ShoppingLine } from "../ui/ShoppingLine";
import { buttonPaper } from "../ui/styles";
import { copyText, toast } from "../ui/toast";

/**
 * Things to buy that are in no recipe: one line to type them, and the list of
 * them, which also shows the extras that sit on a day of the plan.
 */
function Extras() {
	const plan = useApp((s) => s.plan);
	const today = useApp((s) => s.today);
	const addExtra = useApp((s) => s.addExtra);
	const removeExtra = useApp((s) => s.removeExtra);
	const removeMeal = useApp((s) => s.removeMeal);
	const dictionary = useApp((s) => s.data.dictionary);
	// The extras on a day that are to be bought, with where they are.
	const planned = plannedDates(plan).flatMap((date) =>
		day(plan, date).flatMap((meal) =>
			isItem(meal) && meal.buy ? [{ id: meal.id, date, item: meal.item }] : [],
		),
	);
	const rows = [
		...plan.extras.map(({ id, item }) => ({ id, item, when: null, remove: () => removeExtra(id) })),
		...planned.map(({ id, item, date }) => ({
			id,
			item,
			when: formatDay(date, today),
			remove: () => removeMeal(id),
		})),
	];

	return (
		<section className="mt-8">
			<h3 className="font-bold text-xl">Extras</h3>
			<p className="mt-1 mb-3 text-muted text-sm">Anything else to buy.</p>
			<ExtraInput onAdd={addExtra} />
			{rows.length > 0 ? (
				<ul aria-label="Extras" className="mt-3">
					{rows.map(({ id, item, when, remove }) => {
						const { name, quantity } = formatExtra(item, dictionary);
						return (
							<li key={id} className="flex min-h-11 items-center gap-3 border-rule-soft border-b">
								<FoodArt name={item.kind === "catalog" ? item.key : ""} />
								<span className="min-w-0 flex-1 truncate">
									{name}
									{when ? <span className="font-mono text-muted text-xs"> · {when}</span> : null}
								</span>
								<span className="shrink-0 font-mono text-muted text-sm">{quantity}</span>
								<button
									type="button"
									aria-label={`Remove ${name}`}
									onClick={remove}
									className="-mr-2 flex size-11 shrink-0 items-center justify-center font-mono text-danger text-xl"
								>
									×
								</button>
							</li>
						);
					})}
				</ul>
			) : null}
		</section>
	);
}

/** A line is bought or at home: a tap you can feel, a longer one when it was the last to buy. */
function clear(line: GroceryLine, how: "bought" | "have") {
	const undo = store.getState().clearLine(line, how);
	const after = store.getState();
	const done = progress(groceryList(after, after.data), after.grocery.ticks).left === 0;
	navigator.vibrate?.(done ? [10, 50, 25] : 8);
	// Its extra has left the list, so there is no line to tap again.
	if (undo) toast(formatCleared(line, how), { label: "Undo", run: undo });
}

/** The meals the list is for: closed, one line of the receipt's head; open, each with what it still needs. */
function Meals({ meals }: { meals: readonly { date: IsoDate; meal: RecipeMeal }[] }) {
	const today = useApp((s) => s.today);
	const data = useApp((s) => s.data);
	const needs = useNeeds();
	const [shown, setShown] = useState(false);
	const [open, setOpen] = useState<EntryId | null>(null);
	const from = formatResolvedFrom(meals.length);
	if (meals.length === 0) return <p className="mt-1 text-center text-muted text-xs">{from}</p>;
	return (
		<>
			<button
				type="button"
				aria-expanded={shown}
				onClick={() => setShown(!shown)}
				className="mx-auto flex min-h-11 items-center gap-2 px-3 text-muted text-xs"
			>
				<span className="border-rule border-b border-dotted">{from}</span>
				<span aria-hidden="true" className="text-sienna">
					{shown ? "▴" : "▾"}
				</span>
			</button>
			{shown ? (
				<ul aria-label="Meals" className="mb-3 border-rule border-t border-dashed pt-1">
					{meals.map(({ date, meal }) => {
						const left = toBuy(needs.get(meal.id) ?? []);
						return (
							<li key={meal.id}>
								<button
									type="button"
									onClick={() => setOpen(meal.id)}
									className="flex min-h-11 w-full items-center gap-2 text-left text-xs"
								>
									<span className="min-w-12 shrink-0 text-muted">
										{formatDayShort(date, today)}
									</span>
									<span className="min-w-0 flex-1 truncate font-sans text-base">
										{mealTitle(meal, data)}
									</span>
									<span className={`shrink-0 ${left > 0 ? "text-sienna" : "text-muted"}`}>
										<span aria-hidden="true">{left > 0 ? left : "✓"} ›</span>
										<span className="sr-only">{formatToBuy(left)}</span>
									</span>
								</button>
							</li>
						);
					})}
				</ul>
			) : null}
			{open ? <MealSheet id={open} onClose={() => setOpen(null)} /> : null}
		</>
	);
}

/** One line of the receipt. Re-renders only when its own tick changes. */
const Row = memo(function Row({ line, on }: { line: GroceryLine; on: boolean }) {
	return (
		<ShoppingLine
			food={line.key}
			name={line.name}
			quantity={formatLineQuantity(line)}
			note={formatSources(line)}
			on={on}
			onBought={() => clear(line, "bought")}
			onHave={() => clear(line, "have")}
			onBringBack={() => {
				store.getState().bringBack(line);
				navigator.vibrate?.(8);
			}}
		/>
	);
});

/** Everything the plan needs, as a till receipt to tick off in the shop. */
export function GroceryPage() {
	const plan = useApp((s) => s.plan);
	const grocery = useApp((s) => s.grocery);
	const today = useApp((s) => s.today);
	const setRange = useApp((s) => s.setRange);
	const shopped = useApp((s) => s.purchases.length > 0);
	const { aisles, left, total } = useGrocery();

	const end = rangeEnd(grocery.range, plan, today);
	const range = formatRange(today, end, today);
	const meals = plannedDates(plan)
		.filter((date) => date <= end)
		.flatMap((date) => day(plan, date).flatMap((meal) => (isItem(meal) ? [] : [{ date, meal }])));

	return (
		<>
			<PageTitle caption={range}>Grocery</PageTitle>
			<div className="flex flex-wrap gap-2">
				{RANGE_PRESETS.map((preset) => (
					<Chip
						key={preset.label}
						label={preset.label}
						on={sameRange(grocery.range, preset.range)}
						onClick={() => setRange(preset.range)}
					/>
				))}
			</div>
			<p className="mt-3 mb-4 font-mono text-muted text-xs">
				{formatSummary(left, total, range, meals.length)}
			</p>

			{total === 0 ? (
				<div className="flex flex-col items-center rounded-card border border-rule-soft bg-inset px-4 py-8 text-center shadow-card">
					<FoodArt name="" className="mb-3 size-24" />
					<p className="font-mono text-muted text-sm">
						{shopped ? "0 to buy. All done." : "0 to buy. Suspicious."}
					</p>
					<Link to="/" className={`${buttonPaper} mt-4`}>
						Pin some meals
					</Link>
				</div>
			) : (
				<div className="receipt px-4 font-mono text-sm">
					<p className="text-center font-bold tracking-[0.3em]">MENU.LOCK</p>
					<Meals meals={meals} />
					<p className="text-center text-[0.65rem] text-muted">tap a line when it's bought</p>
					{arrange(aisles, grocery.ticks).map((aisle) => (
						<section key={aisle.name} aria-label={aisle.name}>
							<h3 className="mt-4 border-rule border-t border-dashed pt-3 text-muted text-xs uppercase tracking-[0.2em]">
								{aisle.name}
							</h3>
							<ul>
								{aisle.lines.map((line) => (
									<Row key={line.key} line={line} on={isTicked(grocery.ticks, line)} />
								))}
							</ul>
						</section>
					))}
					<p className="mt-4 flex justify-between border-rule border-t border-dashed pt-3 font-bold">
						<span>LEFT TO BUY</span>
						<Roll>{formatLeft(left, total)}</Roll>
					</p>
					<div className="relative">
						<div className="receipt-barcode mt-4" />
						<AnimatePresence>
							{left === 0 ? (
								<motion.p
									initial={{ scale: 2.2, opacity: 0, rotate: -20 }}
									animate={{ scale: 1, opacity: 1, rotate: -7 }}
									exit={{ scale: 0.8, opacity: 0 }}
									transition={stampSpring}
									className="absolute inset-0 m-auto h-fit w-fit border-2 border-sienna bg-inset px-3 py-1 font-bold text-base text-sienna tracking-[0.25em]"
								>
									ALL BOUGHT
								</motion.p>
							) : null}
						</AnimatePresence>
					</div>
					<p className="mt-2 text-center text-[0.65rem] text-muted">
						thank you for cooking at home
					</p>
				</div>
			)}

			<Extras />

			<button
				type="button"
				onClick={() => copyText(formatText(aisles), "List copied")}
				className={`${buttonPaper} mt-8 w-full`}
			>
				Copy list
			</button>
		</>
	);
}
