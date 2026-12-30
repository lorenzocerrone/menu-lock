import { useNavigate, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import type { Recipe } from "../lib/data";
import { formatPlannedOn } from "../lib/format";
import type { Mark } from "../lib/own";
import { recipeDates } from "../lib/plan";
import { useApp } from "../state/app";
import { changeRecipe } from "../state/recipeChanges";
import { Sheet } from "./Sheet";
import { buttonDanger, buttonPaper } from "./styles";
import { toast } from "./toast";

/** Takes a deleted recipe back among the others, for everyone. */
export function BringBack({ recipe }: { recipe: Recipe }) {
	const [busy, setBusy] = useState(false);
	return (
		<button
			type="button"
			disabled={busy}
			aria-label={`Bring back ${recipe.title}`}
			onClick={async () => {
				setBusy(true);
				if (await changeRecipe({ do: "unhide", recipe: recipe.id }))
					toast(`${recipe.title}: brought back`);
				setBusy(false);
			}}
			className={`${buttonPaper} shrink-0`}
		>
			Bring back
		</button>
	);
}

/** On a recipe's page: deletes it, once that is confirmed, or brings a deleted one back. */
export function RecipeDelete({ recipe, mark }: { recipe: Recipe; mark: Mark | undefined }) {
	const plan = useApp((s) => s.plan);
	const today = useApp((s) => s.today);
	const router = useRouter();
	const navigate = useNavigate();
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	if (mark?.kind === "hidden") return <BringBack recipe={recipe} />;

	const { id, title } = recipe;
	const dates = (recipeDates(plan).get(id) ?? []).filter((date) => date >= today);
	const remove = async () => {
		setBusy(true);
		const done = await changeRecipe({ do: "hide", recipe: id });
		setBusy(false);
		if (!done) return;
		setOpen(false);
		if (router.history.canGoBack()) router.history.back();
		else navigate({ to: "/recipes" });
		toast(`${title}: deleted`, {
			label: "Undo",
			run: () => void changeRecipe({ do: "unhide", recipe: id }),
		});
	};
	const toOriginal = async () => {
		setBusy(true);
		if (await changeRecipe({ do: "restore", recipe: id, version: 0 })) {
			setOpen(false);
			toast("The original again");
		}
		setBusy(false);
	};
	return (
		<>
			<button type="button" onClick={() => setOpen(true)} className={buttonDanger}>
				Delete
			</button>
			<Sheet
				open={open}
				onClose={() => setOpen(false)}
				title="Delete this recipe?"
				footer={
					<>
						<button
							type="button"
							onClick={() => setOpen(false)}
							className={`${buttonPaper} flex-1`}
						>
							Keep it
						</button>
						<button
							type="button"
							disabled={busy}
							onClick={remove}
							className={`${buttonDanger} flex-1`}
						>
							Delete
						</button>
					</>
				}
			>
				<p>{title} leaves the recipes, for everyone. It can be brought back.</p>
				{dates.length > 0 ? (
					<p className="mt-2 text-muted">
						It is planned {formatPlannedOn(dates, today)}: it stays there, with its shopping.
					</p>
				) : null}
				{mark?.shared && mark.kind !== "original" ? (
					<button
						type="button"
						disabled={busy}
						onClick={toOriginal}
						className={`${buttonPaper} mt-4 w-full`}
					>
						Back to the original instead
					</button>
				) : null}
			</Sheet>
		</>
	);
}
