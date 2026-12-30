import { useState } from "react";
import { formatChangedOn, formatMark } from "../lib/format";
import type { Mark } from "../lib/own";
import { useApp } from "../state/app";
import { changeRecipe, useChanges } from "../state/recipeChanges";
import { Sheet } from "./Sheet";
import { buttonPaper } from "./styles";
import { toast } from "./toast";

/** On a recipe's card: that it is the household's own, and who changed it last. Opens what was changed. */
export function RecipeMark({ id, mark }: { id: string; mark: Mark }) {
	const today = useApp((s) => s.today);
	const [open, setOpen] = useState(false);
	const { title, detail } = formatMark(mark, today);
	return (
		<>
			<button
				type="button"
				onClick={() => setOpen(true)}
				className="mt-3 flex min-h-13 w-full items-center justify-between gap-3 border-rule border-t border-dashed pt-1 text-left font-mono text-xs"
			>
				<span>
					<span className="block font-bold text-sienna">{title}</span>
					{detail ? <span className="block text-muted">{detail}</span> : null}
					<span className="sr-only">See the changes</span>
				</span>
				<span aria-hidden="true" className="text-lg text-sienna">
					›
				</span>
			</button>
			<Sheet open={open} onClose={() => setOpen(false)} title="Changes">
				<Changes id={id} mark={mark} />
			</Sheet>
		</>
	);
}

/** Every change, newest first, down to the original. */
function Changes({ id, mark }: { id: string; mark: Mark }) {
	const today = useApp((s) => s.today);
	const changes = useChanges(id, mark.version);
	const [busy, setBusy] = useState(false);
	const goBack = async (version: number) => {
		setBusy(true);
		if (await changeRecipe({ do: "restore", recipe: id, version }))
			toast(version === 0 ? "The original again" : "Changed back");
		setBusy(false);
	};
	if (changes === undefined) return <p className="py-3 font-mono text-muted text-sm">Looking…</p>;
	if (changes === null)
		return (
			<div className="rounded-card border border-rule-soft bg-inset p-4 shadow-card">
				{mark.by && mark.date ? (
					<p className="mb-2">
						Last changed by <strong>{mark.by}</strong> on {formatChangedOn(mark.date, today)}.
					</p>
				) : null}
				<p className="text-muted">
					The list of changes isn’t kept on this phone. It shows when menu.lock is connected.
				</p>
			</div>
		);
	const entries = changes.toReversed().map(({ version, by, date, what, hidden }) => ({
		version,
		who: by,
		when: formatChangedOn(date, today),
		what: what.split("; "),
		canGoBack: version !== mark.version && !hidden,
	}));
	if (mark.shared)
		entries.push({
			version: 0,
			who: "The original",
			when: "",
			what: ["as it came with menu.lock"],
			canGoBack: mark.kind !== "original",
		});
	return (
		<>
			<ol className="pt-1">
				{entries.map(({ version, who, when, what, canGoBack }, i) => (
					<li key={version} className="group flex gap-3">
						<span aria-hidden="true" className="flex w-3 shrink-0 flex-col items-center">
							<span
								className={`mt-2 size-2.5 shrink-0 rounded-full border-2 border-sienna ${i === 0 ? "bg-sienna" : ""}`}
							/>
							<span className="-mb-2 flex-1 border-rule border-l-[1.5px] group-last:hidden" />
						</span>
						<div className="min-w-0 flex-1 pb-4">
							<p className="flex items-baseline justify-between gap-3">
								<span>
									<strong>{who}</strong>
									{when ? <span className="font-mono text-muted text-xs"> · {when}</span> : null}
								</span>
								{i === 0 ? <span className="font-mono text-sienna text-xs">now</span> : null}
							</p>
							{what.map((line, n) => (
								<p key={n} className="break-words font-mono text-muted text-xs leading-relaxed">
									{line}
								</p>
							))}
							{canGoBack ? (
								<button
									type="button"
									disabled={busy}
									onClick={() => goBack(version)}
									className={`${buttonPaper} mt-2`}
								>
									Go back to this
								</button>
							) : null}
						</div>
					</li>
				))}
			</ol>
			{entries.length > 1 ? (
				<p className="border-rule border-t border-dashed pt-3 font-mono text-muted text-xs">
					Going back is a change too: nothing here is lost.
				</p>
			) : null}
		</>
	);
}
