import { Link } from "@tanstack/react-router";
import {
	formatDay,
	formatLineQuantity,
	formatNeeds,
	formatOnList,
	formatServes,
} from "../lib/format";
import { allLines } from "../lib/grocery";
import type { Need } from "../lib/needs";
import { toBuy } from "../lib/needs";
import { type EntryId, findMeal, isItem } from "../lib/plan";
import { store, useApp, useGrocery, useNeeds } from "../state/app";
import { Sheet } from "./Sheet";
import { ShoppingLine } from "./ShoppingLine";
import { buttonPaper } from "./styles";

type Props = { id: EntryId; title: string; onClose: () => void; onOpenMeal: () => void };

/**
 * What one planned meal needs, what is missing first: for a look in the cupboard
 * before cooking. A tick here covers what is needed up to that meal's day; when a
 * later meal needs more, the line stays on the grocery list.
 */
export function MealShopping({ id, title, onClose, onOpenMeal }: Props) {
	const plan = useApp((s) => s.plan);
	const today = useApp((s) => s.today);
	const needs = useNeeds().get(id) ?? [];
	const { aisles } = useGrocery();
	const found = findMeal(plan, id);
	if (!found) return null;
	const { date, meal } = found;
	const facts = [
		formatDay(date, today),
		...(!isItem(meal) && meal.servings !== undefined ? [formatServes(meal.servings)] : []),
		formatNeeds(toBuy(needs), needs.length),
	];

	const clear = ({ upTo }: Need, how: "bought" | "have") => {
		store.getState().clearLine(upTo, how, date);
		navigator.vibrate?.(8);
	};
	const lines = allLines(aisles);
	/** How much of it the grocery list asks for, when that is not what this meal does. */
	const note = ({ own, bought }: Need) => {
		const line = bought ? undefined : lines.find(({ key }) => key === own.key);
		return line ? formatOnList(own, line) : "";
	};

	return (
		<Sheet
			open
			onClose={onClose}
			title={title}
			footer={
				<>
					<button type="button" onClick={onOpenMeal} className={`${buttonPaper} flex-1`}>
						Open the meal
					</button>
					<Link to="/grocery" className={`${buttonPaper} flex-1`}>
						Grocery list
					</Link>
				</>
			}
		>
			<p className="mb-2 font-mono text-muted text-xs">{facts.join(" · ")}</p>
			<ul aria-label="Shopping for this meal">
				{[...needs.filter((n) => !n.bought), ...needs.filter((n) => n.bought)].map((need) => (
					<ShoppingLine
						key={need.own.key}
						food={need.own.key}
						name={need.own.name}
						quantity={formatLineQuantity(need.own)}
						note={note(need)}
						on={need.bought}
						onBought={() => clear(need, "bought")}
						onHave={() => clear(need, "have")}
						onBringBack={() => {
							store.getState().bringBack(need.upTo);
							navigator.vibrate?.(8);
						}}
					/>
				))}
			</ul>
		</Sheet>
	);
}
