import { Link, useCanGoBack, useRouter } from "@tanstack/react-router";
import { type ReactNode, useMemo, useState } from "react";
import { formatCount, formatKept } from "../lib/format";
import { membersOf } from "../lib/hearts";
import type { Erase } from "../lib/household";
import { countOwn, deletedRecipes } from "../lib/own";
import { entries, mealCount } from "../lib/plan";
import { useApp, usePlanProgress } from "../state/app";
import { erase, useHistorySize } from "../state/erase";
import { useOffline } from "../state/sync";
import { PageTitle } from "../ui/PageTitle";
import { Sheet } from "../ui/Sheet";
import { buttonDanger, buttonPaper, buttonRemove, input } from "../ui/styles";
import { toast } from "../ui/toast";

const card = "rounded-card border border-rule-soft bg-inset px-3 shadow-card";

/** What a sheet is about to erase, and how much of it there is. */
function Losses({ rows }: { rows: readonly (readonly [string, number | null])[] }) {
	return (
		<>
			<p>This erases, for everyone:</p>
			<dl className={`${card} my-3`}>
				{rows.map(([what, n]) => (
					<div
						key={what}
						className="flex justify-between gap-3 border-rule-soft border-b py-2.5 last:border-b-0"
					>
						<dt>{what}</dt>
						<dd className="font-mono text-muted">{n ?? "?"}</dd>
					</div>
				))}
			</dl>
		</>
	);
}

type AskProps = {
	open: boolean;
	onClose: () => void;
	title: string;
	/** What has to be typed first. */
	word: string;
	what: Erase;
	keep: string;
	action: string;
	done: string;
	children: ReactNode;
};

/** The last question before something is erased for good. */
function Ask({ open, onClose, title, word, what, keep, action, done, children }: AskProps) {
	const [typed, setTyped] = useState("");
	const [busy, setBusy] = useState(false);
	const offline = useOffline();
	const close = () => {
		setTyped("");
		onClose();
	};
	const ready = typed.trim().toUpperCase() === word && !busy && !offline;
	const go = async () => {
		setBusy(true);
		const erased = await erase(what);
		setBusy(false);
		if (!erased) return;
		close();
		toast(done);
	};
	return (
		<Sheet
			open={open}
			onClose={close}
			title={title}
			footer={
				<>
					<button type="button" onClick={close} className={`${buttonPaper} flex-1`}>
						{keep}
					</button>
					<button type="button" disabled={!ready} onClick={go} className={`${buttonRemove} flex-1`}>
						{action}
					</button>
				</>
			}
		>
			{children}
			<p className="mt-3 font-bold text-danger">There is no undo.</p>
			<label className="mt-3 block">
				<span className="mb-1 block font-mono text-muted text-xs">Type {word} to go on</span>
				<input
					value={typed}
					onChange={(event) => setTyped(event.target.value)}
					placeholder={word}
					autoComplete="off"
					autoCapitalize="characters"
					spellCheck={false}
					className={input}
				/>
			</label>
			{offline ? (
				<p role="status" className="mt-2 font-mono text-muted text-xs">
					This needs a connection.
				</p>
			) : null}
		</Sheet>
	);
}

function Back() {
	const router = useRouter();
	return useCanGoBack() ? (
		<button type="button" onClick={() => router.history.back()} className={buttonPaper}>
			‹ Back
		</button>
	) : (
		<Link to="/" className={buttonPaper}>
			‹ Plan
		</Link>
	);
}

/** What it is called and who is in it, once the server has said. */
function Members() {
	const household = useApp((s) => s.household);
	const people = useApp((s) => s.people);
	const you = useApp((s) => s.you);
	if (household === null) return null;
	const members = membersOf(people, you);
	const row = "flex justify-between gap-3 border-rule-soft border-b py-2.5 last:border-b-0";
	return (
		<section aria-label="Who is in it" className={`${card} mb-3`}>
			<h3 className={row}>
				<span className="min-w-0 font-bold [overflow-wrap:anywhere]">{household}</span>
				<span className="shrink-0 font-mono text-muted text-sm">
					{formatCount(members.length, "person", "people")}
				</span>
			</h3>
			<ul>
				{members.map((one) => (
					<li key={one.id} className={row}>
						<span className="min-w-0 [overflow-wrap:anywhere]">{one.name}</span>
						{one.you ? <span className="font-mono text-muted text-sm">you</span> : null}
					</li>
				))}
			</ul>
		</section>
	);
}

/** What belongs to the whole household and to no other page: who is in it, its deleted recipes, and starting over. */
export function HouseholdPage() {
	const data = useApp((s) => s.data);
	const marks = useApp((s) => s.marks);
	const plan = useApp((s) => s.plan);
	const { left } = usePlanProgress();
	const deleted = useMemo(() => deletedRecipes(data, marks).length, [data, marks]);
	const { own, changed } = useMemo(() => countOwn(marks), [marks]);
	const [asking, setAsking] = useState<Erase | null>(null);
	const history = useHistorySize(asking !== null);
	const close = () => setAsking(null);
	return (
		<>
			<div className="mt-1 mb-2">
				<Back />
			</div>
			<PageTitle>Household</PageTitle>
			<Members />
			<Link to="/deleted" className={`${card} flex min-h-12 items-center justify-between gap-3`}>
				<span>Deleted recipes</span>
				<span className="font-mono text-muted text-sm">{deleted} ›</span>
			</Link>

			<h3 className="mt-8 font-bold text-xl">Start over</h3>
			<p className="mt-1 font-mono text-muted text-xs">
				For everyone in the household, on every phone.
			</p>
			<section className={`${card} mt-3 py-3`}>
				<h4 className="font-bold">Reset menu.lock</h4>
				<p className="mt-1 mb-3 text-muted">
					Empties the plan and the grocery list, stops what is cooking, and brings the recipes back
					to how they came. Your own recipes and versions are erased. What you cooked and bought is
					kept.
				</p>
				<button type="button" onClick={() => setAsking("everything")} className={buttonDanger}>
					Reset…
				</button>
			</section>
			<section className={`${card} mt-3 py-3`}>
				<h4 className="font-bold">Delete the history</h4>
				<p className="mt-1 mb-3 text-muted">
					Erases the record of the meals you cooked and the things you bought. The plan, the grocery
					list and the recipes stay.
				</p>
				<button type="button" onClick={() => setAsking("history")} className={buttonDanger}>
					Delete history…
				</button>
			</section>

			<Ask
				open={asking === "everything"}
				onClose={close}
				title="Reset menu.lock?"
				word="RESET"
				what="everything"
				keep="Keep everything"
				action="Reset"
				done="Everything was reset"
			>
				<Losses
					rows={[
						["Planned meals", mealCount(entries(plan))],
						["Left to buy", left],
						["Your own recipes", own],
						["Recipes you changed or deleted", changed],
					]}
				/>
				<p>{formatKept(history)}</p>
			</Ask>
			<Ask
				open={asking === "history"}
				onClose={close}
				title="Delete the history?"
				word="DELETE"
				what="history"
				keep="Keep it"
				action="Delete"
				done="The history was deleted"
			>
				<Losses
					rows={[
						["Meals cooked", history?.cooked ?? null],
						["Things bought", history?.bought ?? null],
					]}
				/>
				<p>Claude will no longer know what you cooked lately.</p>
			</Ask>
		</>
	);
}
