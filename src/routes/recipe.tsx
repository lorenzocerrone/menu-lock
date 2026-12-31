import { getRouteApi, Link, useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { applyChanges } from "../lib/changes";
import type { Recipe } from "../lib/data";
import type { IsoDate } from "../lib/dates";
import {
	formatAddedTo,
	formatEquipment,
	formatLastCooked,
	formatLineChange,
	formatPlannedAmount,
	formatPlannedFor,
	formatStepDetails,
	formatStepNumber,
	formatTiming,
} from "../lib/format";
import { canEdit } from "../lib/own";
import { findMeal, isItem, type RecipeMeal } from "../lib/plan";
import { type Step, toolsOf } from "../lib/steps";
import { useApp, useLastCooked } from "../state/app";
import { wakeSound } from "../state/sound";
import { FoodArt, RecipeArt, ToolArt } from "../ui/Art";
import { DayPicker } from "../ui/DayPicker";
import { HeartButton, LikedBy } from "../ui/Hearts";
import { RecipeDelete } from "../ui/RecipeDelete";
import { RecipeMark } from "../ui/RecipeMark";
import { Roll } from "../ui/Roll";
import { imageTransition } from "../ui/recipeImage";
import { Sheet } from "../ui/Sheet";
import { Stepper } from "../ui/Stepper";
import { StepScene } from "../ui/StepScene";
import { buttonPaper, buttonPrimary } from "../ui/styles";
import { toast } from "../ui/toast";

const route = getRouteApi("/shell/recipe/$id");

function BackButton() {
	const router = useRouter();
	const canGoBack = useCanGoBack();
	// Going back keeps the list's search and filters; a recipe opened from a link has no "back".
	return canGoBack ? (
		<button
			type="button"
			onClick={() => {
				// The illustration travels back to its card.
				router.shouldViewTransition = true;
				router.history.back();
			}}
			className={buttonPaper}
		>
			‹ Back
		</button>
	) : (
		<Link to="/recipes" viewTransition className={buttonPaper}>
			‹ Recipes
		</Link>
	);
}

function Steps({ steps }: { steps: readonly Step[] }) {
	// Which steps are done: for this visit only.
	const [done, setDone] = useState<ReadonlySet<number>>(new Set());
	const flip = (i: number) =>
		setDone((current) => {
			const next = new Set(current);
			if (!next.delete(i)) next.add(i);
			return next;
		});
	return (
		<ol className="mt-2 space-y-2">
			{steps.map((step, i) => (
				<li key={i}>
					<button
						type="button"
						aria-pressed={done.has(i)}
						onClick={() => flip(i)}
						className={`flex w-full gap-3 rounded-card border border-rule-soft bg-inset p-3 text-left shadow-card ${done.has(i) ? "text-faint" : ""}`}
					>
						<span className="font-bold font-mono text-sienna">{formatStepNumber(i)}</span>
						<span className="min-w-0 flex-1">
							<span className="strike" data-on={done.has(i)}>
								{step.text}
							</span>
							{formatStepDetails(step) ? (
								<span className={`mt-1 block font-mono text-xs ${done.has(i) ? "" : "text-muted"}`}>
									{formatStepDetails(step)}
								</span>
							) : null}
						</span>
						<StepScene
							step={step}
							className={`-my-1 size-16 transition-[opacity,filter] ${done.has(i) ? "opacity-35 grayscale" : ""}`}
						/>
					</button>
				</li>
			))}
		</ol>
	);
}

/** The planned meal a recipe was opened from, so it shows that meal's servings and changes. */
type Planned = { date: IsoDate; meal: RecipeMeal };

function RecipeView({ recipe, planned }: { recipe: Recipe; planned: Planned | null }) {
	const plan = useApp((s) => s.plan);
	const today = useApp((s) => s.today);
	const addMeal = useApp((s) => s.addMeal);
	const dictionary = useApp((s) => s.data.dictionary);
	const mark = useApp((s) => s.marks.get(recipe.id));
	const [servings, setServings] = useState(planned?.meal.servings ?? recipe.servings);
	const { lines, skipped } = applyChanges(recipe, planned?.meal.changes, dictionary);
	const changed = (planned?.meal.changes?.length ?? 0) > 0;
	const [picking, setPicking] = useState(false);
	const cooking = useApp((s) => s.cooking);
	const startCooking = useApp((s) => s.startCooking);
	const other = useApp((s) => s.cooking && s.data.recipeById.get(s.cooking.recipe)?.title);
	const navigate = useNavigate();
	const [replacing, setReplacing] = useState(false);
	const mealId = planned?.meal.id;
	/** It is this dish that is being cooked, for this meal. */
	const isCooking = cooking?.recipe === recipe.id && cooking.meal === mealId;
	const cook = () => {
		if (!isCooking) startCooking(recipe.id, servings, mealId);
		wakeSound(); // a page may only make a sound after a tap
		navigate({ to: "/cook" });
	};
	const equipment = formatEquipment(recipe.steps);
	const cooked = useLastCooked().get(recipe.id);
	const facts = [recipe.cuisine, formatTiming(recipe)].filter(Boolean);

	return (
		<article className="pt-3 pb-24">
			<div className="flex justify-between gap-3">
				<BackButton />
				<div className="flex gap-2">
					{canEdit(mark) ? (
						<Link to="/recipe/$id/edit" params={{ id: recipe.id }} className={buttonPaper}>
							Edit
						</Link>
					) : null}
					<RecipeDelete recipe={recipe} mark={mark} />
				</div>
			</div>
			<div
				className={`mt-4 rounded-card border border-rule-soft bg-inset p-2 shadow-lift ${mark ? "pb-1" : "pb-4"}`}
			>
				<RecipeArt
					recipe={recipe}
					className="block aspect-[3/2] w-full rounded-[5px] wide:aspect-[16/9]"
					style={imageTransition(recipe)}
				/>
				<div className="px-2">
					<div className="mt-3 flex items-start justify-between gap-2">
						<h2 className="text-balance font-bold text-3xl leading-tight tracking-tight">
							{recipe.title}
						</h2>
						<div className="-mt-2 -mr-2">
							<HeartButton recipe={recipe.id} />
						</div>
					</div>
					<LikedBy recipe={recipe.id} />
					{recipe.description ? <p className="mt-2 text-muted">{recipe.description}</p> : null}
					{facts.length > 0 ? (
						<p className="mt-2 font-mono text-muted text-xs">{facts.join(" · ")}</p>
					) : null}
					{recipe.tags.length > 0 ? (
						<p className="mt-1 font-mono text-muted text-xs">{recipe.tags.join(" · ")}</p>
					) : null}
					{cooked ? (
						<p className="mt-1 font-mono text-muted text-xs">{formatLastCooked(cooked)}</p>
					) : null}
					{mark ? <RecipeMark id={recipe.id} mark={mark} /> : null}
				</div>
			</div>

			{planned ? (
				<p className="mt-4 font-mono text-sienna text-xs">
					{formatPlannedFor(planned.date, today)}
					{changed ? " · with this meal’s changes" : ""}
				</p>
			) : null}

			<section className="mt-6">
				<div className="flex items-center justify-between gap-3">
					<h3 className="font-bold text-xl">Ingredients</h3>
					<Stepper value={servings} onChange={setServings} label="Servings" />
				</div>
				<ul
					aria-label="Ingredients"
					className="mt-3 rounded-card border border-rule-soft bg-inset px-3 shadow-card"
				>
					{lines.map((line, i) => (
						<li
							key={i}
							className="flex min-h-13 items-center border-rule-soft border-b py-1.5 last:border-b-0"
						>
							<FoodArt name={line.key} className="mr-3 size-9" />
							<span className="min-w-0">
								{line.name}
								{line.note ? <span className="text-muted">, {line.note}</span> : null}
								{line.optional ? (
									<span className="font-mono text-muted text-xs"> (optional)</span>
								) : null}
								{formatLineChange(line) ? (
									<span className="block font-mono text-sienna text-xs">
										{formatLineChange(line)}
									</span>
								) : null}
							</span>
							<span className="mx-1.5 min-w-3 flex-1 translate-y-[0.35em] border-rule border-b-2 border-dotted" />
							<span className="shrink-0 font-mono text-sm">
								<Roll>{formatPlannedAmount(line, servings, recipe.servings)}</Roll>
							</span>
						</li>
					))}
					{skipped.map((line, i) => (
						<li
							key={`skipped-${i}`}
							className="flex min-h-13 items-center border-rule-soft border-b py-1.5 last:border-b-0"
						>
							<FoodArt name={line.key} className="mr-3 size-9 opacity-35 grayscale" />
							<span className="min-w-0 flex-1">
								<span className="text-faint line-through">{line.name}</span>
								<span className="block font-mono text-sienna text-xs">left out</span>
							</span>
						</li>
					))}
				</ul>
			</section>

			<section className="mt-6">
				<h3 className="font-bold text-xl">Steps</h3>
				{equipment ? (
					<div className="mt-3 flex items-center gap-4 rounded-card border border-rule border-dashed px-3 pt-1 pb-3">
						<div className="flex shrink-0 flex-wrap items-end gap-2">
							{[...toolsOf(recipe.steps).keys()].slice(0, 3).map((tool) => (
								<ToolArt key={tool} tool={tool} className="size-12" />
							))}
						</div>
						<p className="pt-2 font-mono text-muted text-xs">Have ready: {equipment}</p>
					</div>
				) : null}
				<Steps steps={recipe.steps} />
			</section>

			<div
				data-fixed
				className="fixed inset-x-0 bottom-0 z-10 flex justify-center px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
			>
				<div className="flex w-full max-w-md gap-3">
					<button
						type="button"
						onClick={() => (cooking && !isCooking ? setReplacing(true) : cook())}
						className={`${planned ? buttonPrimary : buttonPaper} flex-1 shadow-lift`}
					>
						{isCooking ? "Go on cooking" : "Cook"}
					</button>
					{mark?.kind === "hidden" ? null : (
						<button
							type="button"
							onClick={() => setPicking(true)}
							className={`${planned ? buttonPaper : buttonPrimary} flex-1 shadow-lift`}
						>
							Add to week
						</button>
					)}
				</div>
			</div>

			<Sheet
				open={replacing}
				onClose={() => setReplacing(false)}
				title="Cook this instead?"
				footer={
					<>
						<button
							type="button"
							onClick={() => setReplacing(false)}
							className={`${buttonPaper} flex-1`}
						>
							Keep cooking
						</button>
						<button type="button" onClick={cook} className={`${buttonPrimary} flex-1`}>
							Cook this
						</button>
					</>
				}
			>
				<p>
					{other ?? "Another dish"} is being cooked. It stops for everyone, and so do its timers.
				</p>
			</Sheet>

			<Sheet open={picking} onClose={() => setPicking(false)} title="Add to week">
				<DayPicker
					plan={plan}
					today={today}
					onPick={(date) => {
						addMeal(date, recipe.id, servings);
						setPicking(false);
						toast(formatAddedTo(date, today, servings === recipe.servings ? null : servings));
					}}
				/>
			</Sheet>
		</article>
	);
}

/** A recipe to cook from: scale it, tick off the steps, add it to the week. */
export function RecipePage() {
	const { id } = route.useParams();
	const { meal: ref } = route.useSearch();
	const plan = useApp((s) => s.plan);
	const recipe = useApp((s) => s.data.recipeById.get(id));
	const planned = (of: Recipe): Planned | null => {
		const found = ref ? findMeal(plan, ref) : null;
		// A stale reference (the meal was removed, or is on another device) just shows the recipe itself.
		return found && !isItem(found.meal) && found.meal.recipe === of.id
			? { date: found.date, meal: found.meal }
			: null;
	};
	if (!recipe) {
		return (
			<div className="pt-3">
				<h2 className="font-bold text-2xl">No such recipe</h2>
				<p className="mt-2 mb-4 font-mono text-muted text-sm">
					recipe "{id}": not found in menu.lock
				</p>
				<Link to="/recipes" className={buttonPaper}>
					‹ All recipes
				</Link>
			</div>
		);
	}
	// Keyed, so servings and done steps reset when another recipe (or meal) is opened.
	return <RecipeView key={`${recipe.id}@${ref ?? ""}`} recipe={recipe} planned={planned(recipe)} />;
}
