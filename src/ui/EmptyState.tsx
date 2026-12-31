import { FoodArt } from "./Art";
import { PageTitle } from "./PageTitle";

/** A page with nothing on it yet: its title, and one dry mono line on a paper card. */
export function EmptyState({ title, line }: { title: string; line: string }) {
	return (
		<section>
			<PageTitle>{title}</PageTitle>
			<div className="flex items-center gap-4 rounded-card border border-rule-soft bg-inset p-4 shadow-card">
				<FoodArt name="" className="size-16" />
				<p className="font-mono text-muted text-sm">{line}</p>
			</div>
		</section>
	);
}
