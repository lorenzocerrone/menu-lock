import { type ReactNode, useMemo, useState } from "react";
import type { Dictionary } from "../lib/data";
import { formatStepNumber, formatStepUses } from "../lib/format";
import {
	EMPTY_STEP,
	formatFormLine,
	isEmptyStep,
	move,
	type RecipeForm,
	readStep,
	readTag,
} from "../lib/recipeForm";
import { VEGETARIAN_TAG } from "../lib/schema";
import { useApp } from "../state/app";
import { Chip } from "./Chip";
import { Field, TextArea } from "./Field";
import { LineSheet } from "./LineSheet";
import { StepSheet } from "./StepSheet";
import { buttonPaper, input, rowButton } from "./styles";

const card = "rounded-card border border-rule-soft bg-inset px-3 shadow-card";

type FieldsProps = {
	form: RecipeForm;
	onChange: (form: RecipeForm) => void;
	/** The fields that can't be read yet (`Problem.at`). */
	wrong: ReadonlySet<string>;
	/** With the form's new ingredients. */
	dictionary: Dictionary;
};

/** Everything in a recipe that a person can change. */
export function RecipeFields({ form, onChange, wrong, dictionary }: FieldsProps) {
	const [line, setLine] = useState<number | "new" | null>(null);
	const [step, setStep] = useState<number | null>(null);
	/** A text field of the form, by its name there. */
	const field = (name: "title" | "servings" | "prepTime" | "cookTime" | "cuisine" | "author") => ({
		value: form[name],
		onChange: (value: string) => onChange({ ...form, [name]: value }),
		wrong: wrong.has(name),
	});
	const nameOf = (key: string) => dictionary.entries.get(key)?.name ?? key;
	return (
		<>
			<div className="flex flex-col gap-4">
				<Field label="Title" {...field("title")} />
				<TextArea
					label="Description"
					value={form.description}
					onChange={(description) => onChange({ ...form, description })}
				/>
				<div className="flex gap-2.5">
					<Field label="Serves" inputMode="numeric" className="flex-1" {...field("servings")} />
					<Field label="Prep, min" inputMode="numeric" className="flex-1" {...field("prepTime")} />
					<Field label="Cook, min" inputMode="numeric" className="flex-1" {...field("cookTime")} />
				</div>
				<div className="flex gap-2.5">
					<Field label="Cuisine" className="flex-1" {...field("cuisine")} />
					<Field label="Whose recipe" className="flex-1" {...field("author")} />
				</div>
				<Tags tags={form.tags} onChange={(tags) => onChange({ ...form, tags })} />
			</div>

			<Rows
				title="Ingredients"
				caption={form.servings.trim() ? `for ${form.servings.trim()}` : ""}
				hint="Tap one to change it. The amounts count for every meal."
				rows={form.lines.map((one, i) => ({
					name: nameOf(one.key),
					wrong: wrong.has(`line ${i}`),
					content: (
						<>
							<span className="min-w-0 flex-1">
								{nameOf(one.key)}
								{one.note || one.optional ? (
									<span className="block font-mono text-muted text-xs">
										{[one.note, one.optional && "optional"].filter(Boolean).join(", ")}
									</span>
								) : null}
							</span>
							<span className="shrink-0 font-mono text-sm">{formatFormLine(one, dictionary)}</span>
						</>
					),
				}))}
				onOpen={setLine}
				onMove={(at, by) => onChange({ ...form, lines: move(form.lines, at, by) })}
				add="+ Ingredient"
				onAdd={() => setLine("new")}
			/>
			<Rows
				title="Steps"
				rows={form.steps.map((one, i) => ({
					name: `step ${formatStepNumber(i)}`,
					wrong: wrong.has(`step ${i}`),
					content: (
						<>
							<span className="self-start font-bold font-mono text-sienna">
								{formatStepNumber(i)}
							</span>
							<span className="min-w-0 flex-1">
								{one.text || "Nothing yet"}
								<span className="block font-mono text-muted text-xs">
									{formatStepUses(readStep(one).step, dictionary)}
								</span>
							</span>
						</>
					),
				}))}
				onOpen={setStep}
				onMove={(at, by) => onChange({ ...form, steps: move(form.steps, at, by) })}
				add="+ Step"
				onAdd={() => {
					onChange({ ...form, steps: [...form.steps, EMPTY_STEP] });
					setStep(form.steps.length);
				}}
			/>

			<LineSheet
				{...{ form, onChange, dictionary }}
				at={line}
				onAt={setLine}
				wrong={wrong.has(`line ${line}`)}
			/>
			<StepSheet
				{...{ form, onChange, dictionary }}
				at={step}
				onClose={() => {
					setStep(null);
					// One that was added and left empty was not meant.
					const last = form.steps.at(-1);
					if (last && step === form.steps.length - 1 && isEmptyStep(last))
						onChange({ ...form, steps: form.steps.slice(0, -1) });
				}}
			/>
		</>
	);
}

type RowsProps = {
	title: string;
	caption?: string;
	hint?: string;
	rows: { name: string; wrong: boolean; content: ReactNode }[];
	onOpen: (at: number) => void;
	onMove: (at: number, by: -1 | 1) => void;
	add: string;
	onAdd: () => void;
};

/** The ingredients or the steps: a tap opens one, or, while reordering, arrows move it. */
function Rows({ title, caption, hint, rows, onOpen, onMove, add, onAdd }: RowsProps) {
	const [ordering, setOrdering] = useState(false);
	const arrow =
		"flex size-11 items-center justify-center font-mono text-lg text-sienna disabled:text-faint";
	return (
		<section className="mt-7">
			<div className="flex items-baseline justify-between gap-3">
				<h3 className="font-bold text-xl">{title}</h3>
				{caption ? <span className="font-mono text-muted text-xs">{caption}</span> : null}
			</div>
			{hint && rows.length > 0 ? <p className="mt-1 font-mono text-muted text-xs">{hint}</p> : null}
			{rows.length > 0 ? (
				<ul aria-label={title} className={`${card} mt-3`}>
					{rows.map(({ name, wrong, content }, i) => (
						<li key={i} className="border-rule-soft border-b last:border-b-0">
							{ordering ? (
								<div className="flex min-h-12 items-center gap-2.5 py-1">
									{content}
									<span className="flex shrink-0">
										<button
											type="button"
											aria-label={`Move ${name} up`}
											disabled={i === 0}
											onClick={() => onMove(i, -1)}
											className={arrow}
										>
											↑
										</button>
										<button
											type="button"
											aria-label={`Move ${name} down`}
											disabled={i === rows.length - 1}
											onClick={() => onMove(i, 1)}
											className={arrow}
										>
											↓
										</button>
									</span>
								</div>
							) : (
								<button
									type="button"
									onClick={() => onOpen(i)}
									className={`${rowButton} gap-2.5 border-b-0 py-2 ${wrong ? "text-danger" : ""}`}
								>
									{content}
									<span aria-hidden="true" className="font-mono text-sienna">
										›
									</span>
								</button>
							)}
						</li>
					))}
				</ul>
			) : null}
			<div className="mt-3 flex gap-2.5">
				<button type="button" onClick={onAdd} className={`${buttonPaper} flex-1`}>
					{add}
				</button>
				{rows.length > 1 ? (
					<button
						type="button"
						aria-pressed={ordering}
						onClick={() => setOrdering(!ordering)}
						className={`${buttonPaper} flex-1`}
					>
						{ordering ? "Done" : "Reorder"}
					</button>
				) : null}
			</div>
		</section>
	);
}

function Tags({ tags, onChange }: { tags: readonly string[]; onChange: (tags: string[]) => void }) {
	const recipes = useApp((s) => s.data.recipes);
	const known = useMemo(() => [...new Set(recipes.flatMap((one) => one.tags))].sort(), [recipes]);
	const [typed, setTyped] = useState<string | null>(null);
	const add = () => {
		const tag = readTag(typed ?? "", tags);
		if (tag) onChange([...tags, tag]);
		setTyped(null);
	};
	return (
		<div>
			<p className="mb-1 font-mono text-muted text-xs">Tags</p>
			<div className="flex flex-wrap gap-2">
				{tags.map((tag) => (
					<Chip
						key={tag}
						label={`${tag} ×`}
						ariaLabel={`Remove tag ${tag}`}
						on
						onClick={() => onChange(tags.filter((one) => one !== tag))}
					/>
				))}
				{typed === null ? (
					<Chip label="+ Tag" on={false} onClick={() => setTyped("")} />
				) : (
					<form
						onSubmit={(event) => {
							event.preventDefault();
							add();
						}}
						className="flex gap-2"
					>
						<input
							value={typed}
							onChange={(event) => setTyped(event.target.value)}
							// Leaving the field adds it too: a tag that was typed isn't lost.
							onBlur={add}
							aria-label="New tag"
							list="tags"
							autoComplete="off"
							autoCapitalize="none"
							enterKeyHint="done"
							// biome-ignore lint/a11y/noAutofocus: it was opened to type into
							autoFocus
							className={`${input} w-40`}
						/>
						<datalist id="tags">
							{known.map((tag) => (
								<option key={tag} value={tag} />
							))}
						</datalist>
					</form>
				)}
			</div>
			{typed?.trim().toLowerCase() === VEGETARIAN_TAG ? (
				<p className="mt-1 font-mono text-muted text-xs">
					“vegetarian” is worked out from the ingredients.
				</p>
			) : null}
		</div>
	);
}
