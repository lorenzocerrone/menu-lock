import { getRouteApi, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { findRecipe } from "../lib/assistant";
import type { Recipe } from "../lib/data";
import { formatFormChanges, formatNewRecipe, formatProblems } from "../lib/format";
import { canEdit, type Mark } from "../lib/own";
import { toWritten } from "../lib/recipeChanges";
import {
	changesBetween,
	type Draft,
	emptyForm,
	isEmptyForm,
	type Problem,
	type RecipeForm,
	readForm,
	startForm,
	withMade,
} from "../lib/recipeForm";
import { useApp } from "../state/app";
import { keepDraft, loadDraft } from "../state/draft";
import { saveRecipe } from "../state/recipeChanges";
import { useName } from "../state/session";
import { useOffline } from "../state/sync";
import { whenThere } from "../state/whenThere";
import { PageTitle } from "../ui/PageTitle";
import { RecipeFields } from "../ui/RecipeFields";
import { Sheet } from "../ui/Sheet";
import { buttonDanger, buttonPaper, buttonPrimary } from "../ui/styles";
import { toast } from "../ui/toast";

const route = getRouteApi("/shell/recipe/$id/edit");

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
	return <EditRecipe key={id} recipe={recipe} mark={mark} />;
}

function EditRecipe({ recipe, mark }: { recipe: Recipe; mark: Mark | undefined }) {
	const { id } = recipe;
	const known = useApp((s) => s.data.dictionary);
	const router = useRouter();
	const navigate = useNavigate();
	const version = mark?.version ?? 0;
	const fresh = (): Draft => {
		const base = toWritten(recipe);
		return { version, base, form: startForm(base) };
	};
	const [found] = useState(() => loadDraft(id));
	const [draft, setDraft] = useState(() => found ?? fresh());
	const [clashing, setClashing] = useState(false);
	const [busy, setBusy] = useState(false);
	const { form } = draft;
	const base = draft.base ?? toWritten(recipe);

	const read = useMemo(() => readForm(form, id, known), [form, id, known]);
	const dictionary = useMemo(() => withMade(known, form), [known, form]);
	const { recipe: written, ingredients, problems } = read;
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

	const change = (next: RecipeForm) => {
		const kept = { ...draft, form: next };
		setDraft(kept);
		keepDraft(id, kept);
	};
	const leave = () => {
		keepDraft(id, null);
		if (router.history.canGoBack()) router.history.back();
		else navigate({ to: "/recipe/$id", params: { id }, replace: true });
	};
	const save = async () => {
		setBusy(true);
		const how = await saveRecipe({ do: "change", version, recipe: written, ingredients });
		setBusy(false);
		if (how === "saved") {
			setClashing(false);
			leave();
			toast(`${written.title}: saved for everyone`);
		} else
			toast(
				how === "refused" ? "Not saved: something changed meanwhile. Look and try again." : UNSENT,
			);
	};

	return (
		<Editor
			title="Edit recipe"
			again={!!found && mine.length > 0}
			{...{ form, dictionary, problems, busy }}
			onChange={change}
			touched={mine.length + problems.length > 0}
			ready={mine.length > 0}
			says={clash ? `${who} saved a change to this recipe meanwhile.` : formatFormChanges(mine)}
			lose="The recipe stays as it is. What you typed is gone."
			onLeave={leave}
			onSave={() => (clash ? setClashing(true) : save())}
		>
			<Sheet open={clashing} onClose={() => setClashing(false)} title={`${who} changed this too`}>
				<p>A new version was saved while you were editing.</p>
				<div className="my-3 rounded-card border border-rule-soft bg-inset p-3 shadow-card">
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
					<button type="button" disabled={busy} onClick={save} className={buttonPrimary}>
						Save mine instead
					</button>
					<button
						type="button"
						onClick={() => {
							keepDraft(id, null);
							setDraft(fresh());
							setClashing(false);
						}}
						className={buttonPaper}
					>
						Start again from the new version
					</button>
					<button type="button" onClick={() => setClashing(false)} className={buttonPaper}>
						Keep editing
					</button>
				</div>
			</Sheet>
		</Editor>
	);
}

/** Where the form of a new recipe is kept: no recipe has this id. */
const NEW = "new";
const UNSENT = "Not saved: no connection. What you typed is kept.";

/** Makes a recipe for the household, with the same form. */
export function NewRecipePage() {
	const data = useApp((s) => s.data);
	const router = useRouter();
	const navigate = useNavigate();
	const name = useName();
	const [found] = useState(() => loadDraft(NEW));
	const [form, setForm] = useState(() => found?.form ?? emptyForm(name ?? ""));
	const [busy, setBusy] = useState(false);
	const dictionary = useMemo(() => withMade(data.dictionary, form), [data, form]);
	const read = useMemo(() => {
		const made = readForm(form, NEW, data.dictionary);
		// The server refuses a second one too: nobody could tell them apart.
		const there = made.recipe.title ? findRecipe(made.recipe.title, data) : undefined;
		if (!there) return made;
		const where = data.recipes.includes(there)
			? "There is already a recipe with this title"
			: "A deleted recipe has this title: bring it back on the Household page";
		return { ...made, problems: [{ at: "title", text: where }, ...made.problems] };
	}, [form, data]);
	const { recipe: written, ingredients } = read;
	const problems = busy ? [] : read.problems; // once saved, it is that other recipe itself
	const touched = !isEmptyForm(form);

	// Who is signed in may be known only now.
	if (name && !touched && form.author === "") setForm(emptyForm(name));

	const change = (next: RecipeForm) => {
		setForm(next);
		keepDraft(NEW, isEmptyForm(next) ? null : { version: 0, base: null, form: next });
	};
	const leave = () => {
		keepDraft(NEW, null);
		if (router.history.canGoBack()) router.history.back();
		else navigate({ to: "/recipes", replace: true });
	};
	const save = async () => {
		setBusy(true);
		const { id: _, ...recipe } = written;
		const how = await saveRecipe({ do: "add", recipe, ingredients });
		if (how === "saved") {
			keepDraft(NEW, null);
			const saved = await whenThere(recipe.title);
			if (saved) navigate({ to: "/recipe/$id", params: { id: saved.id }, replace: true });
			else navigate({ to: "/recipes", replace: true });
			toast(`${recipe.title}: saved for everyone`);
			return;
		}
		setBusy(false);
		toast(
			how === "refused" ? "Not saved: something changed meanwhile. Look and try again." : UNSENT,
		);
	};
	return (
		<Editor
			title="New recipe"
			again={!!found && touched}
			{...{ form, dictionary, problems, busy, touched }}
			onChange={change}
			isNew
			ready
			says={formatNewRecipe(form.lines.length, form.steps.length)}
			lose="What you typed is gone."
			onLeave={leave}
			onSave={save}
		/>
	);
}

type EditorProps = {
	title: string;
	/** It has what was typed another time. */
	again: boolean;
	form: RecipeForm;
	onChange: (form: RecipeForm) => void;
	dictionary: React.ComponentProps<typeof RecipeFields>["dictionary"];
	problems: readonly Problem[];
	/** What is still missing is no mistake yet. */
	isNew?: boolean;
	/** There is something to lose. */
	touched: boolean;
	/** There is something to save, once nothing is wrong. */
	ready: boolean;
	busy: boolean;
	/** What saving would do. */
	says: string;
	/** What is lost by leaving. */
	lose: string;
	onLeave: () => void;
	onSave: () => void;
	children?: React.ReactNode;
};

/** The form with its bar: what saving does or what is wrong, and the way out. */
function Editor(props: EditorProps) {
	const { title, again, form, onChange, dictionary, problems, isNew = false, touched } = props;
	const { ready, busy, says, lose, onLeave, onSave, children } = props;
	const offline = useOffline();
	const [leaving, setLeaving] = useState(false);
	const mistakes = isNew ? problems.filter(({ missing }) => !missing) : problems;
	const missing = problems.filter((one) => !mistakes.includes(one));
	const texts = (some: readonly Problem[]) => formatProblems(some.map(({ text }) => text));
	const [tone, status] =
		mistakes.length > 0
			? ["text-danger", texts(mistakes)]
			: missing.length > 0
				? ["text-muted", texts(missing)]
				: offline && ready
					? ["text-sienna", "Saving needs a connection. What you typed stays on this phone."]
					: [ready ? "text-sienna" : "text-muted", says];
	return (
		<article className="pb-40">
			<PageTitle>{title}</PageTitle>
			{again ? (
				<p className="-mt-2 mb-4 font-mono text-sienna text-xs">
					With what you typed before and didn’t save.
				</p>
			) : null}
			<RecipeFields
				form={form}
				onChange={onChange}
				wrong={new Set(mistakes.map(({ at }) => at))}
				dictionary={dictionary}
			/>

			<div
				data-fixed
				className="fixed inset-x-0 bottom-0 z-10 border-rule-soft border-t bg-panel px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
			>
				<div className="mx-auto max-w-3xl">
					<p role="status" className={`mb-2 line-clamp-2 font-mono text-xs ${tone}`}>
						{status}
					</p>
					<div className="flex gap-3">
						<button
							type="button"
							onClick={() => (touched ? setLeaving(true) : onLeave())}
							className={buttonPaper}
						>
							Cancel
						</button>
						<button
							type="button"
							disabled={busy || offline || problems.length > 0 || !ready}
							onClick={onSave}
							className={`${buttonPrimary} flex-1`}
						>
							Save for everyone
						</button>
					</div>
				</div>
			</div>

			<Sheet
				open={leaving}
				onClose={() => setLeaving(false)}
				title={isNew ? "Throw away this recipe?" : "Throw away your changes?"}
				footer={
					<>
						<button
							type="button"
							onClick={() => setLeaving(false)}
							className={`${buttonPaper} flex-1`}
						>
							Keep editing
						</button>
						<button type="button" onClick={onLeave} className={`${buttonDanger} flex-1`}>
							Throw away
						</button>
					</>
				}
			>
				<p>{lose}</p>
			</Sheet>
			{children}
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
