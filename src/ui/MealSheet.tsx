import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { formatDay, formatMovedTo, formatTotalTime } from "../lib/format";
import { day, type EntryId, findMeal, isItem } from "../lib/plan";
import { useApp } from "../state/app";
import { DayPicker } from "./DayPicker";
import { ItemEditor } from "./ItemEditor";
import { MealChanges } from "./MealChanges";
import { mealTitle } from "./mealTitle";
import { Sheet } from "./Sheet";
import { Stepper } from "./Stepper";
import { buttonDanger, rowButton } from "./styles";
import { toast } from "./toast";

/** The sheet of one meal: servings, order, another day, its recipe, remove. */
export function MealSheet({ id, onClose }: { id: EntryId; onClose: () => void }) {
	const plan = useApp((s) => s.plan);
	const today = useApp((s) => s.today);
	const data = useApp((s) => s.data);
	const { setServings, moveMeal, removeMeal, setItem, changeMeal, resetChange } = useApp((s) => s);
	const [moving, setMoving] = useState(false);
	const found = findMeal(plan, id);
	if (!found) return null;
	const { date, index, meal: entry } = found;
	const recipe = isItem(entry) ? undefined : data.recipeById.get(entry.recipe);

	if (moving) {
		return (
			<Sheet open onClose={onClose} title="Move to…">
				<DayPicker
					plan={plan}
					today={today}
					exclude={date}
					onPick={(to) => {
						moveMeal(id, to);
						toast(formatMovedTo(to, today));
						onClose();
					}}
				/>
			</Sheet>
		);
	}

	/** What can be done with the meal as a whole: under everything there is to read. */
	const actions = (
		<div className="mt-5 border-rule-soft border-t">
			{recipe ? (
				<Link
					to="/recipe/$id"
					params={{ id: recipe.id }}
					// The recipe as this meal has it: its servings and its changes.
					search={(prev) => ({ ...prev, meal: id })}
					className={rowButton}
				>
					View recipe and steps <span className="font-mono text-muted">›</span>
				</Link>
			) : null}
			<button
				type="button"
				disabled={index === 0}
				onClick={() => moveMeal(id, date, index - 1)}
				className={rowButton}
			>
				Move up <span className="font-mono text-muted">↑</span>
			</button>
			<button
				type="button"
				disabled={index >= day(plan, date).length - 1}
				onClick={() => moveMeal(id, date, index + 1)}
				className={rowButton}
			>
				Move down <span className="font-mono text-muted">↓</span>
			</button>
			<button type="button" onClick={() => setMoving(true)} className={rowButton}>
				Move to… <span className="font-mono text-muted">›</span>
			</button>
			<button
				type="button"
				onClick={() => {
					removeMeal(id);
					onClose();
				}}
				className={`${buttonDanger} mt-4 w-full`}
			>
				Remove
			</button>
		</div>
	);
	const when = formatDay(date, today);

	// A recipe: what it is, for how many, and its ingredients (each one tappable to change it).
	if (recipe && !isItem(entry)) {
		return (
			<Sheet open onClose={onClose} title={recipe.title}>
				<MealChanges
					recipe={recipe}
					meal={entry}
					onChange={(change) => changeMeal(id, change)}
					onReset={(key) => resetChange(id, key)}
					header={
						<>
							<p className="font-mono text-muted text-xs">
								{[when, formatTotalTime(recipe), recipe.cuisine].filter(Boolean).join(" · ")}
							</p>
							{recipe.description ? <p className="mt-2">{recipe.description}</p> : null}
							<div className="mt-3 flex min-h-14 items-center justify-between gap-3 border-rule-soft border-y">
								<span>Servings</span>
								<Stepper
									value={entry.servings ?? recipe.servings}
									onChange={(n) => setServings(id, n)}
									label="Servings"
								/>
							</div>
						</>
					}
					footer={actions}
				/>
			</Sheet>
		);
	}

	// An extra, or a recipe this build doesn't know.
	return (
		<Sheet open onClose={onClose} title={mealTitle(entry, data)}>
			<p className="font-mono text-muted text-xs">{when}</p>
			{isItem(entry) ? (
				<ItemEditor
					// A fresh form when the item changes (it was saved, or another one was opened).
					key={`${id}.${JSON.stringify(entry.item)}`}
					meal={entry}
					onChange={(change) => setItem(id, change)}
				/>
			) : null}
			{actions}
		</Sheet>
	);
}
