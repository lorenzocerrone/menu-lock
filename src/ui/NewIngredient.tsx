import { type FormEvent, useState } from "react";
import { type Dictionary, foodsOf } from "../lib/data";
import { type NewIngredient as Made, nearest } from "../lib/recipeChanges";
import { makeIngredient, saysAnimal, typedFrom } from "../lib/recipeForm";
import { AISLES, type Aisle, HOUSEHOLD_AISLE } from "../lib/schema";
import { Chip } from "./Chip";
import { Field, YesNo } from "./Field";
import { buttonPaper, buttonPrimary } from "./styles";

const UNITS = [
	{ unit: "g", label: "grams" },
	{ unit: "ml", label: "millilitres" },
	{ unit: "pcs", label: "pieces" },
] as const;
const isFoodAisle = (aisle: Aisle) => aisle !== HOUSEHOLD_AISLE;

type Props = {
	/** What was typed, or one that was made here before and isn't saved yet. */
	from: string | Made;
	/** With the form's new ingredients. */
	dictionary: Dictionary;
	onMade: (made: Made) => void;
	/** One that is there already, after all. */
	onPick: (key: string) => void;
	onBack: () => void;
};

/** An ingredient that isn't in the list yet. It is saved with the recipe. */
export function NewIngredient({ from, dictionary, onMade, onPick, onBack }: Props) {
	const before = typeof from === "string" ? undefined : from;
	const [typed, setTyped] = useState(() =>
		typeof from === "string"
			? { name: from, unit: null, aisle: null, perPiece: "", animal: false }
			: typedFrom(from),
	);
	const [tried, setTried] = useState(false);
	const set = (more: Partial<typeof typed>) => setTyped({ ...typed, ...more });
	const result = makeIngredient(typed, dictionary, before?.key);
	const near = before ? [] : nearest(foodsOf(dictionary), typed.name, 3);
	const save = (event: FormEvent) => {
		event.preventDefault();
		if ("made" in result) onMade(result.made);
		else setTried(true);
	};
	return (
		<form onSubmit={save}>
			{near.length > 0 ? (
				<div className="mb-4">
					<p className="mb-1 font-mono text-muted text-xs">Is it one of these?</p>
					<div className="flex flex-wrap gap-2">
						{near.map((key) => (
							<Chip
								key={key}
								label={dictionary.entries.get(key)?.name ?? key}
								on={false}
								onClick={() => onPick(key)}
							/>
						))}
					</div>
				</div>
			) : null}
			<Field label="Name" value={typed.name} onChange={(name) => set({ name })} />
			<p className="mt-4 mb-1 font-mono text-muted text-xs">Bought in</p>
			<div className="flex flex-wrap gap-2">
				{UNITS.map(({ unit, label }) => (
					<Chip key={unit} label={label} on={typed.unit === unit} onClick={() => set({ unit })} />
				))}
			</div>
			<p className="mt-4 mb-1 font-mono text-muted text-xs">Aisle</p>
			<div className="flex flex-wrap gap-2">
				{AISLES.filter(isFoodAisle).map((aisle) => (
					<Chip
						key={aisle}
						label={aisle}
						on={typed.aisle === aisle}
						onClick={() => set({ aisle: aisle as Made["aisle"] })}
					/>
				))}
			</div>
			{typed.aisle && !saysAnimal(typed.aisle) ? (
				<div className="mt-2">
					<YesNo
						label="Made from meat or fish"
						value={typed.animal}
						onChange={(animal) => set({ animal })}
					/>
				</div>
			) : null}
			<div className="mt-4">
				<Field
					label={
						typed.unit === "ml"
							? "One piece holds, in ml (if you count it)"
							: "One piece weighs, in g (if you count it)"
					}
					value={typed.perPiece}
					onChange={(perPiece) => set({ perPiece })}
					inputMode="decimal"
					placeholder="leave empty"
				/>
			</div>
			<p className="mt-4 rounded-card border border-sienna bg-inset p-3">
				<strong>Check all of this.</strong> It can’t be changed once the recipe is saved.
			</p>
			{tried && "problem" in result ? (
				<p role="alert" className="mt-3 font-mono text-danger text-xs">
					{result.problem}
				</p>
			) : null}
			<div className="mt-4 flex gap-3">
				<button type="button" onClick={onBack} className={buttonPaper}>
					Back
				</button>
				<button type="submit" className={`${buttonPrimary} min-w-0 flex-1`}>
					<span className="truncate">{before ? "Done" : `Add ${typed.name.trim() || "it"}`}</span>
				</button>
			</div>
		</form>
	);
}
