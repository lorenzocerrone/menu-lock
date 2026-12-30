import { getRouteApi, Link } from "@tanstack/react-router";
import { AnimatePresence } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import {
	activeCount,
	activeOptions,
	clearFilters,
	optionLabel,
	queryFromSearch,
	queryToSearch,
	type RecipeQuery,
	toggle,
} from "../lib/filters";
import {
	formatCount,
	formatFiltersButton,
	formatLastCooked,
	formatPlannedOn,
	formatPlannedStay,
	formatShown,
	formatShowRecipes,
} from "../lib/format";
import { recipeDates } from "../lib/plan";
import { useApp, useFound, useLastCooked } from "../state/app";
import { changeRecipe } from "../state/recipeChanges";
import { Chip } from "../ui/Chip";
import { PageTitle } from "../ui/PageTitle";
import { RecipeCard } from "../ui/RecipeCard";
import { RecipeFilters } from "../ui/RecipeFilters";
import { Sheet } from "../ui/Sheet";
import { buttonPaper, buttonPrimary, buttonRemove, input } from "../ui/styles";
import { toast } from "../ui/toast";

const route = getRouteApi("/shell/recipes");

/** Every recipe, with search and filters. The query lives in the address, so a filtered list can be sent. */
export function RecipesPage() {
	const search = route.useSearch();
	const navigate = route.useNavigate();
	const query = useMemo(() => queryFromSearch(search), [search]);
	const [sheet, setSheet] = useState(false);

	const setQuery = (next: RecipeQuery) => navigate({ search: queryToSearch(next), replace: true });

	// The field keeps what is typed (a trailing space included); the address holds it trimmed.
	const [text, setText] = useState(query.search);
	useEffect(() => {
		setText((current) => (current.trim() === query.search ? current : query.search));
	}, [query.search]);

	const plan = useApp((s) => s.plan);
	const today = useApp((s) => s.today);
	const planned = useMemo(() => recipeDates(plan), [plan]);
	const data = useApp((s) => s.data);
	const all = data.recipes;
	const marks = useApp((s) => s.marks);
	const recipes = useFound(all, query);
	const cooked = useLastCooked();
	const active = activeOptions(query);

	/** The ids selected, or `null` when not selecting. Kept while the search and the filters change. */
	const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
	const [busy, setBusy] = useState(false);
	const chosen = selected ? all.filter(({ id }) => selected.has(id)) : []; // another phone may delete one
	const stays = formatPlannedStay(
		chosen.flatMap(({ id, title }) => {
			const dates = (planned.get(id) ?? []).filter((date) => date >= today);
			return dates.length > 0 ? [{ title, dates }] : [];
		}),
		today,
	);
	const ours = recipes.filter(({ id }) => ["new", "version"].includes(marks.get(id)?.kind ?? ""));
	const select = (more: readonly { id: string }[]) =>
		setSelected((now) => new Set([...(now ?? []), ...more.map(({ id }) => id)]));
	const flip = (id: string) =>
		setSelected((now) => {
			const next = new Set(now);
			if (!next.delete(id)) next.add(id);
			return next;
		});
	const remove = async () => {
		const ids = chosen.map(({ id }) => id);
		setBusy(true);
		const done = await changeRecipe(ids.map((recipe) => ({ do: "hide", recipe })));
		setBusy(false);
		if (!done) return;
		setSelected(null);
		toast(`${formatCount(ids.length, "recipe")} deleted`, {
			label: "Undo",
			run: () => void changeRecipe(ids.map((recipe) => ({ do: "unhide", recipe }))),
		});
	};

	return (
		<>
			<PageTitle caption={formatShown(recipes.length, all.length)}>
				{selected ? `${chosen.length} selected` : "Recipes"}
			</PageTitle>
			<div className="flex gap-2">
				<input
					type="search"
					value={text}
					onChange={(event) => {
						setText(event.target.value);
						setQuery({ ...query, search: event.target.value });
					}}
					placeholder="Search recipes"
					aria-label="Search recipes"
					className={input}
				/>
				<button type="button" onClick={() => setSheet(true)} className={`${buttonPaper} shrink-0`}>
					{formatFiltersButton(activeCount(query))}
				</button>
			</div>
			<div className="mt-3 flex flex-wrap gap-2">
				{selected ? (
					<>
						<button type="button" onClick={() => select(recipes)} className={buttonPaper}>
							Select all {recipes.length}
						</button>
						{ours.length > 0 ? (
							<button type="button" onClick={() => select(ours)} className={buttonPaper}>
								Select ours
							</button>
						) : null}
						<button type="button" onClick={() => setSelected(null)} className={buttonPaper}>
							Cancel
						</button>
					</>
				) : (
					<>
						<Link to="/recipe/new" className={`${buttonPaper} flex-1`}>
							+ New recipe
						</Link>
						<button
							type="button"
							onClick={() => setSelected(new Set())}
							className={`${buttonPaper} flex-1`}
						>
							Select
						</button>
					</>
				)}
			</div>
			{active.length > 0 ? (
				<div className="mt-3 flex flex-wrap gap-2">
					{active.map((option) => (
						<Chip
							key={`${option.kind}:${option.value}`}
							label={`${optionLabel(option)} ×`}
							ariaLabel={`Remove filter ${optionLabel(option)}`}
							on
							onClick={() => setQuery(toggle(query, option))}
						/>
					))}
				</div>
			) : null}

			{recipes.length === 0 ? (
				<div className="mt-7 rounded-card border border-rule-soft bg-inset p-4 shadow-card">
					<p className="font-mono text-muted text-sm">0 recipes resolved. Too picky?</p>
					<button
						type="button"
						onClick={() => {
							setText("");
							setQuery(clearFilters({ ...query, search: "" }));
						}}
						className={`${buttonPaper} mt-3`}
					>
						Clear search and filters
					</button>
				</div>
			) : (
				<ul className="mt-7 grid grid-cols-2 gap-x-4 gap-y-7 wide:grid-cols-3">
					<AnimatePresence mode="popLayout" initial={false}>
						{recipes.map((recipe, i) => (
							<RecipeCard
								key={recipe.id}
								recipe={recipe}
								index={i}
								planned={formatPlannedOn(planned.get(recipe.id) ?? [], today)}
								cooked={
									query.sort === "longest" ? formatLastCooked(cooked.get(recipe.id)) : undefined
								}
								select={
									selected
										? { on: selected.has(recipe.id), flip: () => flip(recipe.id) }
										: undefined
								}
							/>
						))}
					</AnimatePresence>
				</ul>
			)}

			{selected ? (
				<>
					{/* The last cards can be scrolled out from under the bar. */}
					<div className="h-20" />
					<div className="fixed inset-x-0 bottom-0 z-20 border-rule-soft border-t bg-panel px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
						<div className="mx-auto max-w-md">
							{stays ? <p className="mb-2 font-mono text-muted text-xs">{stays}</p> : null}
							<button
								type="button"
								disabled={busy || chosen.length === 0}
								onClick={remove}
								className={`${buttonRemove} w-full`}
							>
								Delete {formatCount(chosen.length, "recipe")}
							</button>
						</div>
					</div>
				</>
			) : null}

			<Sheet
				open={sheet}
				onClose={() => setSheet(false)}
				title="Filters"
				footer={
					<>
						<button
							type="button"
							disabled={active.length === 0}
							onClick={() => setQuery(clearFilters(query))}
							className={buttonPaper}
						>
							Clear
						</button>
						<button
							type="button"
							onClick={() => setSheet(false)}
							className={`${buttonPrimary} flex-1`}
						>
							{formatShowRecipes(recipes.length)}
						</button>
					</>
				}
			>
				<RecipeFilters recipes={all} query={query} onChange={setQuery} />
			</Sheet>
		</>
	);
}
