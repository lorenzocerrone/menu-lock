import {
	type CollisionDetection,
	closestCenter,
	DndContext,
	type DragEndEvent,
	DragOverlay,
	KeyboardSensor,
	PointerSensor,
	useDroppable,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	SortableContext,
	sortableKeyboardCoordinates,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { type IsoDate, planDays, WEEKDAY_SHORT, weekday, ymd } from "../lib/dates";
import {
	formatAddedTo,
	formatDate,
	formatDay,
	formatDayInline,
	formatMealDetails,
	formatMovedTo,
	formatPlanCaption,
	formatToBuyFor,
	formatWeekStart,
} from "../lib/format";
import { type Need, toBuy } from "../lib/needs";
import {
	day,
	type EntryId,
	entries,
	findMeal,
	isEmpty,
	isItem,
	lastDate,
	type MealEntry,
	mealCount,
} from "../lib/plan";
import { useApp, useNeeds, usePlanProgress } from "../state/app";
import { FoodArt, RecipeArt } from "../ui/Art";
import { ExtraInput } from "../ui/ExtraInput";
import { MealSheet } from "../ui/MealSheet";
import { MealShopping } from "../ui/MealShopping";
import { mealTitle } from "../ui/mealTitle";
import { PageTitle } from "../ui/PageTitle";
import { RecipePicker } from "../ui/RecipePicker";
import { Sheet } from "../ui/Sheet";
import { Stamp } from "../ui/Stamp";
import { buttonDanger, buttonPaper, rowButton } from "../ui/styles";
import { toast } from "../ui/toast";
import { Underline } from "../ui/Underline";

/** Where a dragged meal can land: on a meal (its id) or on a day. */
const DAY = "day:";
/** The meal or day nearest up or down: how far sideways a finger strays says nothing. */
const nearest: CollisionDetection = (args) => {
	const { collisionRect, active } = args;
	const left = active.rect.current.initial?.left ?? collisionRect.left;
	return closestCenter({ ...args, collisionRect: { ...collisionRect, left } });
};
const dayId = (date: IsoDate) => `${DAY}${date}`;

/** What is planned, in small: the dish, or the item. */
function MealArt({ entry }: { entry: MealEntry }) {
	const recipe = useApp((s) => (isItem(entry) ? undefined : s.data.recipeById.get(entry.recipe)));
	const size = "size-12 shrink-0 rounded-card";
	if (recipe) return <RecipeArt recipe={recipe} className={size} />;
	return (
		<span className={`${size} flex items-center justify-center bg-wash`}>
			<FoodArt
				name={isItem(entry) && entry.item.kind === "catalog" ? entry.item.key : ""}
				className="size-9"
			/>
		</span>
	);
}

function MealName({ entry }: { entry: MealEntry }) {
	const data = useApp((s) => s.data);
	const details = formatMealDetails(entry, data.dictionary);
	return (
		<span className="min-w-0">
			<span className="block font-medium leading-tight">{mealTitle(entry, data)}</span>
			{details.length > 0 ? (
				<span className="mt-0.5 block font-mono text-muted text-xs">{details.join(" · ")}</span>
			) : null}
		</span>
	);
}

type MealProps = {
	entry: MealEntry;
	needs: readonly Need[];
	onOpen: () => void;
	onShop: () => void;
};

/**
 * A meal as a ticket: the handle to drag it by, its name (a tap opens its sheet),
 * and a stub with what is left to buy for it (a tap shows what).
 */
function Meal({ entry, needs, onOpen, onShop }: MealProps) {
	const {
		attributes,
		listeners,
		setNodeRef,
		setActivatorNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({ id: entry.id });
	const data = useApp((s) => s.data);
	const title = mealTitle(entry, data);
	const left = toBuy(needs);
	return (
		<div
			ref={setNodeRef}
			style={{ transform: CSS.Translate.toString(transform), transition }}
			className={`flex min-h-18 ${isDragging ? "opacity-30" : ""}`}
		>
			<button
				type="button"
				ref={setActivatorNodeRef}
				{...attributes}
				{...listeners}
				aria-label={`Move ${title}`}
				className="-mr-2 flex w-11 shrink-0 cursor-grab touch-none items-center justify-center font-mono text-faint tracking-[-0.25em]"
			>
				⋮⋮
			</button>
			<button
				type="button"
				onClick={onOpen}
				className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pr-2 text-left"
			>
				<MealArt entry={entry} />
				<MealName entry={entry} />
			</button>
			{needs.length > 0 ? (
				<button
					type="button"
					onClick={onShop}
					aria-label={formatToBuyFor(left, title)}
					className="flex w-15 shrink-0 flex-col items-center justify-center border-rule border-l border-dashed font-mono"
				>
					{left > 0 ? (
						<>
							<span className="font-bold text-lg text-sienna leading-none">{left}</span>
							<span className="mt-1 text-[0.65rem] text-muted">to buy</span>
						</>
					) : (
						<span className="-rotate-6 border border-sienna px-1 py-0.5 font-bold text-[0.55rem] text-sienna uppercase leading-tight tracking-wider">
							all
							<br />
							bought
						</span>
					)}
				</button>
			) : null}
		</div>
	);
}

type DayProps = {
	date: IsoDate;
	today: IsoDate;
	meals: readonly MealEntry[];
	needs: ReadonlyMap<EntryId, readonly Need[]>;
	onAdd: () => void;
	onOpen: (id: EntryId) => void;
	onShop: (id: EntryId) => void;
};

/** One day: a page with its tickets when it is today or has meals, else a single ruled row. */
function Day({ date, today, meals, needs, onAdd, onOpen, onShop }: DayProps) {
	const { setNodeRef, isOver } = useDroppable({ id: dayId(date) });
	const isToday = date === today;
	const label = formatDay(date, today);
	const over = isOver ? "outline-2 outline-sienna outline-dashed outline-offset-2" : "";

	if (!isToday && meals.length === 0) {
		return (
			<button
				type="button"
				ref={setNodeRef}
				onClick={onAdd}
				aria-label={`Add a meal on ${formatDate(date)}`}
				className={`flex min-h-11 w-full items-center border-rule-soft border-b font-mono text-muted text-xs ${over}`}
			>
				<span className="w-16 shrink-0 text-center">
					{WEEKDAY_SHORT[weekday(date)]} {ymd(date)[2]}
				</span>
				<span className="flex-1 pl-3 text-left text-faint">—</span>
				<span className="px-3 text-base text-sienna">+</span>
			</button>
		);
	}
	return (
		<section
			ref={setNodeRef}
			aria-label={formatDate(date)}
			className={`flex overflow-hidden rounded-card border border-rule-soft bg-inset shadow-card ${over}`}
		>
			<button
				type="button"
				onClick={onAdd}
				aria-label={`Add a meal on ${formatDate(date)}`}
				className={`plan-margin flex w-16 shrink-0 flex-col items-center justify-center pt-2 font-mono ${isToday ? "bg-sienna text-on-sienna" : ""}`}
			>
				<span className="text-[0.65rem] uppercase tracking-widest">
					{WEEKDAY_SHORT[weekday(date)]}
				</span>
				<span className="font-bold text-3xl leading-none tracking-tight">{ymd(date)[2]}</span>
				<span className={`flex h-7 items-center text-lg ${isToday ? "" : "text-sienna"}`}>+</span>
			</button>
			<div className="min-w-0 flex-1">
				{label !== formatDate(date) ? (
					<p className="flex h-line items-center border-rule-soft border-b px-3">
						<span className="font-bold">
							{label}
							<Underline className="-mt-1 block h-1.5 w-full text-sienna" />
						</span>
					</p>
				) : null}
				{meals.length === 0 ? (
					<p className="flex h-line items-center px-3 text-muted">Nothing pinned yet</p>
				) : null}
				<SortableContext
					items={meals.map((entry) => entry.id)}
					strategy={verticalListSortingStrategy}
				>
					<ul>
						<AnimatePresence initial={false} mode="popLayout">
							{meals.map((entry) => (
								<motion.li
									key={entry.id}
									initial={{ opacity: 0, x: -12 }}
									animate={{ opacity: 1, x: 0 }}
									exit={{ opacity: 0, x: 12 }}
									transition={{ duration: 0.18, ease: "easeOut" }}
									className="border-rule-soft border-b last:border-b-0"
								>
									<Meal
										entry={entry}
										needs={needs.get(entry.id) ?? []}
										onOpen={() => onOpen(entry.id)}
										onShop={() => onShop(entry.id)}
									/>
								</motion.li>
							))}
						</AnimatePresence>
					</ul>
				</SortableContext>
			</div>
		</section>
	);
}

/** The coming days and what is pinned on them. */
export function PlannerPage() {
	const plan = useApp((s) => s.plan);
	const today = useApp((s) => s.today);
	const data = useApp((s) => s.data);
	const { addMeal, addItem, moveMeal, clearPlan } = useApp((s) => s);
	const [adding, setAdding] = useState<IsoDate | null>(null);
	// The day an extra is being added to, and whether it will go on the grocery list.
	const [extraFor, setExtraFor] = useState<IsoDate | null>(null);
	const [buyExtra, setBuyExtra] = useState(true);
	const openExtra = (date: IsoDate) => {
		setBuyExtra(true); // every extra starts on the grocery list
		setExtraFor(date);
	};
	const [open, setOpen] = useState<EntryId | null>(null);
	/** The meal whose shopping is shown. */
	const [shopping, setShopping] = useState<EntryId | null>(null);
	const needs = useNeeds();
	const { left, total } = usePlanProgress();
	const [clearing, setClearing] = useState(false);
	const [dragging, setDragging] = useState<EntryId | null>(null);
	const days = planDays(today, lastDate(plan));

	const sensors = useSensors(
		useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
		useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
	);

	const drop = ({ active, over }: DragEndEvent) => {
		setDragging(null);
		navigator.vibrate?.(10);
		const id = String(active.id);
		const from = findMeal(plan, id);
		if (!from || !over) return;
		const target = String(over.id);
		// Dropped on a meal: take its position. On a day: go to its end.
		const onMeal = findMeal(plan, target);
		const to = onMeal?.date ?? target.slice(DAY.length);
		moveMeal(id, to, onMeal?.index);
		if (to !== from.date) toast(formatMovedTo(to, today));
	};
	const shoppingFor = shopping ? findMeal(plan, shopping)?.meal : undefined;
	const draggedEntry = dragging ? findMeal(plan, dragging)?.meal : undefined;

	return (
		<>
			<PageTitle caption={formatPlanCaption(mealCount(entries(plan)), left, total)}>Plan</PageTitle>
			<DndContext
				sensors={sensors}
				collisionDetection={nearest}
				onDragStart={({ active }) => setDragging(String(active.id))}
				onDragEnd={drop}
				onDragCancel={() => setDragging(null)}
			>
				<ol className="space-y-2.5">
					{days.map((date) => (
						<li key={date}>
							{formatWeekStart(date, today) ? (
								<p className="mt-6 mb-3 w-fit font-mono text-[0.65rem] text-sienna uppercase tracking-[0.2em]">
									{formatWeekStart(date, today)}
									<Underline className="block h-1.5 w-full" />
								</p>
							) : null}
							<Day
								date={date}
								today={today}
								meals={day(plan, date)}
								onAdd={() => setAdding(date)}
								needs={needs}
								onOpen={setOpen}
								onShop={setShopping}
							/>
						</li>
					))}
				</ol>
				<DragOverlay>
					{draggedEntry ? (
						<div className="flex min-h-18 -rotate-1 scale-[1.03] items-center rounded-card border border-rule-soft bg-inset pr-3 shadow-lift">
							<span className="-mr-2 w-11 shrink-0 text-center font-mono text-faint tracking-[-0.25em]">
								⋮⋮
							</span>
							<span className="mr-2.5">
								<MealArt entry={draggedEntry} />
							</span>
							<MealName entry={draggedEntry} />
						</div>
					) : null}
				</DragOverlay>
			</DndContext>

			<button
				type="button"
				disabled={isEmpty(plan)}
				onClick={() => setClearing(true)}
				className="mx-auto mt-6 flex min-h-11 items-center px-4 font-mono text-muted text-xs underline disabled:opacity-40"
			>
				Clear plan
			</button>

			<Sheet
				open={adding !== null}
				onClose={() => setAdding(null)}
				title={adding ? `Add to ${formatDay(adding, today)}` : "Add a meal"}
			>
				<RecipePicker
					recipes={data.recipes}
					onExtra={() => {
						// The same day, the other sheet.
						if (adding) openExtra(adding);
						setAdding(null);
					}}
					onPick={(recipe) => {
						if (!adding) return;
						addMeal(adding, recipe.id);
						toast(formatAddedTo(adding, today));
						setAdding(null);
					}}
				/>
			</Sheet>

			<Sheet
				open={extraFor !== null}
				onClose={() => setExtraFor(null)}
				title={extraFor ? `Extra for ${formatDayInline(extraFor, today)}` : "Add an extra"}
			>
				<p className="mb-3 text-muted">
					Anything that is not a recipe: an ingredient from the list, or whatever you type.
				</p>
				<ExtraInput
					autoFocus
					onAdd={(item) => {
						if (!extraFor) return;
						addItem(extraFor, item, buyExtra);
						toast(formatAddedTo(extraFor, today));
						setExtraFor(null);
					}}
				/>
				<button
					type="button"
					aria-pressed={buyExtra}
					onClick={() => setBuyExtra(!buyExtra)}
					className={`${rowButton} mt-4`}
				>
					On the grocery list
					<Stamp on={buyExtra} />
				</button>
				<p className="mt-2 font-mono text-muted text-xs">
					Switch it off for something you already have (leftovers): it stays on the plan only.
				</p>
			</Sheet>

			{open ? <MealSheet id={open} onClose={() => setOpen(null)} /> : null}

			{shoppingFor ? (
				<MealShopping
					id={shoppingFor.id}
					title={mealTitle(shoppingFor, data)}
					onClose={() => setShopping(null)}
					onOpenMeal={() => {
						// The same meal, the other sheet.
						setShopping(null);
						setOpen(shoppingFor.id);
					}}
				/>
			) : null}

			<Sheet open={clearing} onClose={() => setClearing(false)} title="Clear plan">
				<p className="mb-3 text-muted">
					This clears it for the whole household. Both also untick the grocery list.
				</p>
				<div className="space-y-3">
					<button
						type="button"
						onClick={() => {
							clearPlan("meals");
							setClearing(false);
						}}
						className={`${buttonPaper} w-full`}
					>
						Meals only (keep the extras)
					</button>
					<button
						type="button"
						onClick={() => {
							clearPlan("everything");
							setClearing(false);
						}}
						className={`${buttonDanger} w-full`}
					>
						Everything
					</button>
				</div>
			</Sheet>
		</>
	);
}
