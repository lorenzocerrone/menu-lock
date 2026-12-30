import { useState } from "react";
import { formatSteps } from "../lib/format";
import {
	addLine,
	type FormLine,
	type RecipeForm,
	removeLine,
	stepsUsing,
	swapLine,
	unitsFor,
} from "../lib/recipeForm";
import { useApp } from "../state/app";
import { Field, YesNo } from "./Field";
import { IngredientSearch } from "./IngredientSearch";
import { Sheet } from "./Sheet";
import { buttonPaper, buttonPrimary, rowButton } from "./styles";
import { useLast } from "./useLast";

type Props = {
	form: RecipeForm;
	onChange: (form: RecipeForm) => void;
	/** Which ingredient; "new": one to look for. `null`: closed. */
	at: number | "new" | null;
	onAt: (at: number | null) => void;
	/** Its amount can't be read. */
	wrong: boolean;
};

const NONE: ReadonlySet<string> = new Set();

/** One ingredient of a recipe being edited. What is typed goes into the form at once. */
export function LineSheet({ form, onChange, at, onAt, wrong }: Props) {
	const dictionary = useApp((s) => s.data.dictionary);
	const shown = useLast(at);
	const line = typeof shown === "number" ? form.lines[shown] : undefined;
	const name = line && (dictionary.entries.get(line.key)?.name ?? line.key);
	return (
		<Sheet
			open={at === "new" || (at !== null && !!line)}
			onClose={() => onAt(null)}
			title={name ?? "Add an ingredient"}
			footer={
				line ? (
					<button type="button" onClick={() => onAt(null)} className={`${buttonPrimary} flex-1`}>
						Done
					</button>
				) : undefined
			}
		>
			{line && typeof shown === "number" ? (
				<LineFields
					key={`${shown}:${line.key}`}
					at={shown}
					{...{ form, onChange, line, wrong }}
					onRemoved={() => onAt(null)}
				/>
			) : (
				<IngredientSearch
					label="Add an ingredient"
					exclude={NONE}
					taken=""
					autoFocus
					onPick={(key) => {
						onChange(addLine(form, key, dictionary));
						onAt(form.lines.length); // straight to its amount
					}}
				/>
			)}
		</Sheet>
	);
}

type FieldsProps = Pick<Props, "form" | "onChange" | "wrong"> & {
	at: number;
	line: FormLine;
	onRemoved: () => void;
};

function LineFields({ form, onChange, at, line, wrong, onRemoved }: FieldsProps) {
	const dictionary = useApp((s) => s.data.dictionary);
	const [swapping, setSwapping] = useState(false);
	const set = (more: Partial<FormLine>) =>
		onChange({ ...form, lines: form.lines.with(at, { ...line, ...more }) });
	if (swapping)
		return (
			<>
				<button type="button" onClick={() => setSwapping(false)} className={`${buttonPaper} mb-4`}>
					‹ Back
				</button>
				<IngredientSearch
					label="Use instead"
					exclude={new Set(form.lines.map(({ key }) => key))}
					taken="in this recipe"
					autoFocus
					onPick={(key) => onChange(swapLine(form, at, key, dictionary))}
				/>
			</>
		);
	// There a second time: the steps keep the other one.
	const twice = form.lines.filter(({ key }) => key === line.key).length > 1;
	const steps = twice ? "" : formatSteps(stepsUsing(form, line.key));
	return (
		<>
			<div className="flex gap-2">
				<Field
					label={`How much, for ${form.servings.trim() || "?"}`}
					value={line.amount}
					onChange={(amount) => set({ amount })}
					wrong={wrong}
					inputMode="decimal"
					placeholder="to taste"
					className="flex-1"
				/>
				<UnitField line={line} onChange={(unit) => set({ unit })} />
			</div>
			<p className="mt-1 font-mono text-muted text-xs">
				{wrong ? "A number, or nothing for “to taste”." : "Empty means “to taste”."}
			</p>
			<div className="mt-4">
				<Field
					label="Note"
					value={line.note}
					onChange={(note) => set({ note })}
					placeholder="finely chopped"
				/>
			</div>
			<div className="mt-2">
				<YesNo label="Optional" value={line.optional} onChange={(optional) => set({ optional })} />
			</div>
			<div className="mt-4 rounded-card border border-rule-soft bg-inset px-3 shadow-card">
				<button type="button" onClick={() => setSwapping(true)} className={rowButton}>
					<span className="py-2">
						Use something else instead
						{steps ? (
							<span className="block font-mono text-muted text-xs">
								Goes into {steps} too, but their text stays
							</span>
						) : null}
					</span>
					<span aria-hidden="true" className="font-mono text-sienna">
						›
					</span>
				</button>
				<button
					type="button"
					onClick={() => {
						onRemoved();
						onChange(removeLine(form, at));
					}}
					className={`${rowButton} border-b-0`}
				>
					<span className="py-2 text-danger">
						Remove from the recipe
						{steps ? (
							<span className="block font-mono text-muted text-xs">
								Also taken out of {steps}, but not of their text
							</span>
						) : null}
					</span>
				</button>
			</div>
		</>
	);
}

/** The unit: one of those that make sense for it, or a word of one's own ("ball"). */
function UnitField({ line, onChange }: { line: FormLine; onChange: (unit: string) => void }) {
	const dictionary = useApp((s) => s.data.dictionary);
	// Those at first: a word that is being typed is no choice yet.
	const [units] = useState(() => unitsFor(line, dictionary));
	const [own, setOwn] = useState(false);
	if (own)
		return (
			<Field
				label="Unit"
				value={line.unit}
				onChange={onChange}
				placeholder="ball"
				autoCapitalize="none"
				autoFocus
				className="w-28 shrink-0"
			/>
		);
	return (
		<label className="block w-28 shrink-0">
			<span className="mb-1 block font-mono text-muted text-xs">Unit</span>
			<select
				value={line.unit}
				onChange={(event) => {
					const { value } = event.target;
					if (value === "other") setOwn(true);
					onChange(value === "other" ? "" : value);
				}}
				className="h-11 w-full rounded-card border border-rule-soft bg-inset px-2 font-mono text-sm focus:outline-none focus-visible:border-sienna"
			>
				{line.unit === "" ? <option value="">–</option> : null}
				{units.map((unit) => (
					<option key={unit} value={unit}>
						{unit}
					</option>
				))}
				<option value="other">other…</option>
			</select>
		</label>
	);
}
