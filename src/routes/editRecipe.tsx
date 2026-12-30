import { getRouteApi, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { type ReactNode, useMemo, useState } from "react";
import type { Recipe } from "../lib/data";
import { formatFormChanges, formatProblems, formatStepNumber, formatStepUses } from "../lib/format";
import { canEdit, type Mark } from "../lib/own";
import { toWritten } from "../lib/recipeChanges";
import {
	changesBetween,
	type Draft,
	EMPTY_STEP,
	formatFormLine,
	isEmptyStep,
	move,
	type RecipeForm,
	readForm,
	readStep,
	readTag,
	startForm,
} from "../lib/recipeForm";
import { VEGETARIAN_TAG } from "../lib/schema";
import { useApp } from "../state/app";
import { keepDraft, loadDraft } from "../state/draft";
import { saveRecipe } from "../state/recipeChanges";
import { useOffline } from "../state/sync";
import { Chip } from "../ui/Chip";
import { Field, TextArea } from "../ui/Field";
import { LineSheet } from "../ui/LineSheet";
import { PageTitle } from "../ui/PageTitle";
import { Sheet } from "../ui/Sheet";
import { StepSheet } from "../ui/StepSheet";
import { buttonDanger, buttonPaper, buttonPrimary, input, rowButton } from "../ui/styles";
import { toast } from "../ui/toast";

const route = getRouteApi("/shell/recipe/$id/edit");
const card = "rounded-card border border-rule-soft bg-inset px-3 shadow-card";

/** Changes a recipe for everyone, as the household's version of it. */
export function EditRecipePage() {
	const { id } = route.useParams();
	const recipe = useApp((s) => s.data.recipeById.get(id));
	const mark = useApp((s) => s.marks.get(id));
	// One that is deleted on another phone meanwhile stays open: what was typed isn't lost.
	const [editable] = useState(() => canEdit(mark));
	if (!recipe || !editable)
		return (
			<div className="pt-3">
				<h2 className="font-bold text-2xl">This recipe can’t be edited</h2>
				<p className="mt-2 mb-4 text-muted">
					It isn’t among the recipes, or this phone can’t read your version of it.
				</p>
				<Link to="/recipes" className={buttonPaper}>
					‹ All recipes
				</Link>
			</div>
		);
	return <RecipeEditor key={id} recipe={recipe} mark={mark} />;
}

function RecipeEditor({ recipe, mark }: { recipe: Recipe; mark: Mark | undefined }) {
	const { id } = recipe;
	const { dictionary } = useApp((s) => s.data);
	const router = useRouter();
	const navigate = useNavigate();
	const offline = useOffline();
	const version = mark?.version ?? 0;
	const fresh = (): Draft => {
		const base = toWritten(recipe);
		return { version, base, form: startForm(base) };
	};
	const [found] = useState(() => loadDraft(id));
	const [draft, setDraft] = useState(() => found ?? fresh());
	const [ask, setAsk] = useState<"leave" | "clash" | null>(null);
	const [busy, setBusy] = useState(false);
	const { form, base } = draft;

	const { recipe: written, problems } = useMemo(
		() => readForm(form, id, dictionary),
		[form, id, dictionary],
	);
	const mine = useMemo(
		() => changesBetween(base, written, dictionary),
		[base, written, dictionary],
	);
	// What was saved since this was started, by someone else or on another phone.
	const theirs = useMemo(
		() => changesBetween(base, toWritten(recipe), dictionary),
		[base, recipe, dictionary],
	);
	const deleted = mark?.kind === "hidden";
	const clash = !busy && version !== draft.version && (theirs.length > 0 || deleted);
	const who = mark?.by ?? "Someone";

	// Nothing was typed yet: it simply follows what is new.
	if (version !== draft.version && mine.length + problems.length === 0) setDraft(fresh());

	const keep = (next: Draft) => {
		setDraft(next);
		keepDraft(id, next);
	};
	const change = (next: RecipeForm) => keep({ ...draft, form: next });
	const leave = () => {
		keepDraft(id, null);
		if (router.history.canGoBack()) router.history.back();
		else navigate({ to: "/recipe/$id", params: { id }, replace: true });
	};
	const save = async () => {
		setBusy(true);
		const how = await saveRecipe({ version, recipe: written });
		setBusy(false);
		if (how === "saved") {
			setAsk(null);
			leave();
			toast(`${written.title}: saved for everyone`);
		} else
			toast(
				how === "refused"
					? "Not saved: the recipe changed meanwhile. Look and try again."
					: "Not saved: no connection. What you typed is kept.",
			);
	};

	return (
		<article className="pb-40">
			<PageTitle>Edit recipe</PageTitle>
			{found && mine.length > 0 ? (
				<p className="-mt-2 mb-4 font-mono text-sienna text-xs">
					With what you typed before and didn’t save.
				</p>
			) : null}
			<Fields form={form} onChange={change} wrong={new Set(problems.map(({ at }) => at))} />

			<div
				data-fixed
				className="fixed inset-x-0 bottom-0 z-10 border-rule-soft border-t bg-panel px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
			>
				<div className="mx-auto max-w-3xl">
					<p
						role="status"
						className={`mb-2 line-clamp-2 font-mono text-xs ${problems.length > 0 ? "text-danger" : mine.length > 0 ? "text-sienna" : "text-muted"}`}
					>
						{problems.length > 0
							? formatProblems(problems.map(({ text }) => text))
							: offline && mine.length > 0
								? "Saving needs a connection. What you typed stays on this phone."
								: clash
									? `${who} saved a change to this recipe meanwhile.`
									: formatFormChanges(mine)}
					</p>
					<div className="flex gap-3">
						<button
							type="button"
							onClick={() => (mine.length + problems.length > 0 ? setAsk("leave") : leave())}
							className={buttonPaper}
						>
							Cancel
						</button>
						<button
							type="button"
							disabled={busy || offline || problems.length > 0 || mine.length === 0}
							onClick={() => (clash ? setAsk("clash") : save())}
							className={`${buttonPrimary} flex-1`}
						>
							Save for everyone
						</button>
					</div>
				</div>
			</div>

			<Sheet
				open={ask === "leave"}
				onClose={() => setAsk(null)}
				title="Throw away your changes?"
				footer={
					<>
						<button type="button" onClick={() => setAsk(null)} className={`${buttonPaper} flex-1`}>
							Keep editing
						</button>
						<button type="button" onClick={leave} className={`${buttonDanger} flex-1`}>
							Throw away
						</button>
					</>
				}
			>
				<p>The recipe stays as it is. What you typed is gone.</p>
			</Sheet>

			<Sheet open={ask === "clash"} onClose={() => setAsk(null)} title={`${who} changed this too`}>
				<p>A new version was saved while you were editing.</p>
				<div className={`${card} my-3 py-3`}>
					<p className="font-bold">{who}</p>
					<Lines lines={deleted ? ["deleted the recipe", ...theirs] : theirs} />
					<p className="mt-3 border-rule-soft border-t pt-3 font-bold">You, not saved yet</p>
					<Lines lines={mine} />
				</div>
				<p className="mb-4 font-mono text-muted text-xs">
					{deleted
						? "Saving yours keeps the recipe deleted. It can be brought back on the Household page."
						: "Whichever you choose, the other version stays in the list of changes."}
				</p>
				<div className="flex flex-col gap-2.5">
					<button type="button" disabled={busy || offline} onClick={save} className={buttonPrimary}>
						Save mine instead
					</button>
					<button
						type="button"
						onClick={() => {
							keepDraft(id, null);
							setDraft(fresh());
							setAsk(null);
						}}
						className={buttonPaper}
					>
						Start again from the new version
					</button>
					<button type="button" onClick={() => setAsk(null)} className={buttonPaper}>
						Keep editing
					</button>
				</div>
			</Sheet>
		</article>
	);
}

const Lines = ({ lines }: { lines: readonly string[] }) => (
	<ul className="mt-1 break-words font-mono text-xs leading-relaxed">
		{lines.map((line, i) => (
			<li key={i}>{line}</li>
		))}
	</ul>
);

type FieldsProps = {
	form: RecipeForm;
	onChange: (form: RecipeForm) => void;
	/** The fields that can't be read yet (`Problem.at`). */
	wrong: ReadonlySet<string>;
};

/** Everything in a recipe that a person can change. */
function Fields({ form, onChange, wrong }: FieldsProps) {
	const dictionary = useApp((s) => s.data.dictionary);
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
				{...{ form, onChange }}
				at={line}
				onAt={setLine}
				wrong={wrong.has(`line ${line}`)}
			/>
			<StepSheet
				{...{ form, onChange }}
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
			{hint ? <p className="mt-1 font-mono text-muted text-xs">{hint}</p> : null}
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
