import { useState } from "react";
import type { Dictionary } from "../lib/data";
import { formatSteps } from "../lib/format";
import type { NewIngredient as Made } from "../lib/recipeChanges";
import {
	addLine,
	type FormLine,
	putMade,
	type RecipeForm,
	removeLine,
	stepsUsing,
	swapLine,
	unitsFor,
	withMade,
} from "../lib/recipeForm";
import { useApp } from "../state/app";
import { Field, YesNo } from "./Field";
import { IngredientSearch } from "./IngredientSearch";
import { NewIngredient } from "./NewIngredient";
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
	/** With the form's new ingredients. */
	dictionary: Dictionary;
};

/** Beside the ingredient itself: looking for another one, or making one that isn't there yet. */
type View = "line" | "search" | { make: string | Made };

/** One ingredient of a recipe being edited. What is typed goes into the form at once. */
export function LineSheet({ form, onChange, at, onAt, wrong, dictionary }: Props) {
	const known = useApp((s) => s.data.dictionary);
	const shown = useLast(at);
	const [chosen, setView] = useState<View>("line");
	const line = typeof shown === "number" ? form.lines[shown] : undefined;
	const view = chosen === "line" && !line ? "search" : chosen;
	const name = line && (dictionary.entries.get(line.key)?.name ?? line.key);
	const go = (next: number | null) => {
		setView("line");
		onAt(next);
	};
	/** In place of the ingredient that is open, or as one more. */
	const use = (key: string, now = form, all = dictionary) => {
		if (typeof shown === "number") {
			onChange(swapLine(now, shown, key, all));
			setView("line");
		} else {
			onChange(addLine(now, key, all));
			go(form.lines.length); // straight to its amount
		}
	};
	const made = form.made.find(({ key }) => key === line?.key);
	const title =
		typeof view === "object"
			? "New ingredient"
			: view === "line"
				? name
				: line
					? `Instead of ${name}`
					: "Add an ingredient";
	return (
		<Sheet
			open={at === "new" || (at !== null && !!line)}
			onClose={() => go(null)}
			title={title ?? ""}
			footer={
				view === "line" ? (
					<button type="button" onClick={() => go(null)} className={`${buttonPrimary} flex-1`}>
						Done
					</button>
				) : undefined
			}
		>
			{typeof view === "object" ? (
				<NewIngredient
					from={view.make}
					dictionary={dictionary}
					onMade={(one) => {
						const now = putMade(form, one, known);
						if (typeof view.make === "string") use(one.key, now, withMade(known, now));
						else {
							onChange(now);
							setView("line");
						}
					}}
					onPick={(key) => use(key)}
					onBack={() => setView(typeof view.make === "string" ? "search" : "line")}
				/>
			) : view === "line" && line && typeof shown === "number" ? (
				<LineFields
					// Its units are those of the ingredient, which may be changed here.
					key={`${shown}:${line.key}:${JSON.stringify(made)}`}
					at={shown}
					{...{ form, onChange, line, wrong, dictionary }}
					onSwap={() => setView("search")}
					onMade={made && (() => setView({ make: made }))}
					onRemoved={() => go(null)}
				/>
			) : (
				<>
					{line ? (
						<button type="button" onClick={() => setView("line")} className={`${buttonPaper} mb-4`}>
							‹ Back
						</button>
					) : null}
					<IngredientSearch
						label={line ? "Use instead" : "Add an ingredient"}
						exclude={line ? new Set(form.lines.map(({ key }) => key)) : NONE}
						taken="in this recipe"
						dictionary={dictionary}
						autoFocus
						onPick={(key) => use(key)}
						onNew={(typed) => setView({ make: typed })}
					/>
				</>
			)}
		</Sheet>
	);
}
const NONE: ReadonlySet<string> = new Set();

type FieldsProps = Pick<Props, "form" | "onChange" | "wrong" | "dictionary"> & {
	at: number;
	line: FormLine;
	onSwap: () => void;
	/** Changes what it is: only for one that isn't saved yet. */
	onMade: (() => void) | undefined;
	onRemoved: () => void;
};

function LineFields(props: FieldsProps) {
	const { form, onChange, at, line, wrong, dictionary, onSwap, onMade, onRemoved } = props;
	const set = (more: Partial<FormLine>) =>
		onChange({ ...form, lines: form.lines.with(at, { ...line, ...more }) });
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
				<UnitField line={line} dictionary={dictionary} onChange={(unit) => set({ unit })} />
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
				{onMade ? (
					<button type="button" onClick={onMade} className={rowButton}>
						<span className="py-2">
							New: change its name, unit or aisle
							<span className="block font-mono text-muted text-xs">Until the recipe is saved</span>
						</span>
						<span aria-hidden="true" className="font-mono text-sienna">
							›
						</span>
					</button>
				) : null}
				<button type="button" onClick={onSwap} className={rowButton}>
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
function UnitField({
	line,
	dictionary,
	onChange,
}: {
	line: FormLine;
	dictionary: Dictionary;
	onChange: (unit: string) => void;
}) {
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
