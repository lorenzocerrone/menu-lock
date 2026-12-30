import type { Dictionary } from "../lib/data";
import { formatKeptDetails, formatStepNumber, formatUse } from "../lib/format";
import { type FormStep, flipUse, type RecipeForm, readStep } from "../lib/recipeForm";
import { Chip } from "./Chip";
import { Field, TextArea, YesNo } from "./Field";
import { Sheet } from "./Sheet";
import { buttonDanger, buttonPaper, buttonPrimary } from "./styles";
import { useLast } from "./useLast";

type Props = {
	form: RecipeForm;
	onChange: (form: RecipeForm) => void;
	/** Which step; `null`: closed. */
	at: number | null;
	/** With the form's new ingredients. */
	dictionary: Dictionary;
	onClose: () => void;
};

/** One step of a recipe being edited. What is typed goes into the form at once. */
export function StepSheet({ form, onChange, at, dictionary, onClose }: Props) {
	const shown = useLast(at);
	const step = shown === null ? undefined : form.steps[shown];
	return (
		<Sheet
			open={at !== null && !!step}
			onClose={onClose}
			title={`Step ${formatStepNumber(shown ?? 0)}`}
			footer={
				<>
					<button
						type="button"
						onClick={() => {
							onClose();
							onChange({ ...form, steps: form.steps.filter((_, i) => i !== at) });
						}}
						className={buttonDanger}
					>
						Remove step
					</button>
					<button type="button" onClick={onClose} className={`${buttonPrimary} flex-1`}>
						Done
					</button>
				</>
			}
		>
			{step && shown !== null ? (
				<StepFields
					step={step}
					dictionary={dictionary}
					keys={[...new Set(form.lines.map(({ key }) => key))]}
					onChange={(next) => onChange({ ...form, steps: form.steps.with(shown, next) })}
				/>
			) : null}
		</Sheet>
	);
}

type FieldsProps = {
	step: FormStep;
	/** The recipe's ingredients. */
	keys: readonly string[];
	dictionary: Dictionary;
	onChange: (step: FormStep) => void;
};

function StepFields({ step, keys, dictionary, onChange }: FieldsProps) {
	const set = (more: Partial<FormStep>) => onChange({ ...step, ...more });
	const { problem } = readStep(step);
	const kept = formatKeptDetails(step.kept);
	const wrongTime = !!problem && step.text.trim() !== "";
	return (
		<>
			<TextArea label="What to do" value={step.text} onChange={(text) => set({ text })} />
			<div className="mt-4 flex gap-2">
				<Field
					label="Minutes"
					value={step.minutes}
					onChange={(minutes) => set({ minutes })}
					wrong={wrongTime}
					inputMode="decimal"
					className="flex-1"
				/>
				<Field
					label="At most"
					value={step.most}
					onChange={(most) => set({ most })}
					wrong={wrongTime}
					inputMode="decimal"
					className="flex-1"
				/>
			</div>
			{wrongTime ? (
				<p className="mt-1 font-mono text-danger text-xs">Not right yet: {problem}.</p>
			) : null}
			{step.minutes.trim() ? (
				<div className="mt-2">
					<YesNo
						label="Needs nobody meanwhile"
						value={step.handsOff}
						onChange={(handsOff) => set({ handsOff })}
					/>
				</div>
			) : null}
			<p className="mt-4 mb-1 font-mono text-muted text-xs">
				{keys.length > 0 ? "Ingredients used" : "Ingredients used: add them to the recipe first."}
			</p>
			<div className="flex flex-wrap gap-2">
				{keys.map((key) => {
					const name = dictionary.entries.get(key)?.name ?? key;
					const use = step.uses.find(({ ingredient, off }) => ingredient === key && !off);
					const label = [name, use && formatUse(use)].filter(Boolean).join(", ");
					return (
						<Chip
							key={key}
							label={use ? `${label} ×` : `+ ${label}`}
							ariaLabel={label}
							on={!!use}
							onClick={() => onChange(flipUse(step, key))}
						/>
					);
				})}
			</div>
			{kept.length > 0 ? (
				<>
					<p className="mt-4 mb-1 font-mono text-muted text-xs">Kept for cooking mode</p>
					<div className="flex items-center justify-between gap-3 rounded-card border border-rule-soft bg-inset p-3 shadow-card">
						<ul
							aria-label="Kept for cooking mode"
							className="min-w-0 break-words font-mono text-xs"
						>
							{kept.map((line) => (
								<li key={line}>{line}</li>
							))}
						</ul>
						<button
							type="button"
							onClick={() => set({ kept: {} })}
							className={`${buttonPaper} shrink-0`}
						>
							Clear
						</button>
					</div>
					<p className="mt-1 font-mono text-muted text-xs">
						Do they still fit your text? If not, clear them, or ask Claude to redo them.
					</p>
				</>
			) : null}
		</>
	);
}
