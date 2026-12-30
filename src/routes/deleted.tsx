import { Link } from "@tanstack/react-router";
import { formatDeletedBy } from "../lib/format";
import { deletedRecipes } from "../lib/own";
import { useApp } from "../state/app";
import { PageTitle } from "../ui/PageTitle";
import { BringBack } from "../ui/RecipeDelete";
import { buttonPaper } from "../ui/styles";

/** The recipes the household deleted. Nothing is lost: each can be read, and brought back. */
export function DeletedPage() {
	const today = useApp((s) => s.today);
	const data = useApp((s) => s.data);
	const marks = useApp((s) => s.marks);
	const deleted = deletedRecipes(data, marks);
	return (
		<>
			<Link to="/household" className={`${buttonPaper} mt-1 mb-2`}>
				‹ Household
			</Link>
			<PageTitle>Deleted recipes</PageTitle>
			{deleted.length === 0 ? (
				<p className="text-muted">There are none.</p>
			) : (
				<>
					<p className="font-mono text-muted text-xs">
						Not in the list or the picker. Meals already planned keep them.
					</p>
					<ul
						aria-label="Deleted recipes"
						className="mt-3 rounded-card border border-rule-soft bg-inset px-3 shadow-card"
					>
						{deleted.map(({ recipe, mark }) => (
							<li
								key={recipe.id}
								className="flex items-center gap-3 border-rule-soft border-b py-2 last:border-b-0"
							>
								<Link
									to="/recipe/$id"
									params={{ id: recipe.id }}
									search={{}}
									className="flex min-h-11 min-w-0 flex-1 flex-col justify-center"
								>
									<span>{recipe.title}</span>
									<span className="font-mono text-muted text-xs">
										{formatDeletedBy(mark, today)}
									</span>
								</Link>
								<BringBack recipe={recipe} />
							</li>
						))}
					</ul>
				</>
			)}
		</>
	);
}
