import { Link, Outlet, useLocation } from "@tanstack/react-router";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { formatDropped, formatMoved, formatOffline, formatWelcome } from "../lib/format";
import { useApp, useGrocery } from "../state/app";
import {
	SIGN_IN,
	SIGN_OUT,
	useMoved,
	useRefused,
	useSignedOut,
	useStopped,
} from "../state/session";
import { PREVIEW } from "../state/storage";
import { useOffline } from "../state/sync";
import { CookingStrip } from "./CookingStrip";
import { spring } from "./motion";
import { Roll } from "./Roll";
import { Toasts } from "./Toasts";

const TABS = [
	{ to: "/", label: "Plan" },
	{ to: "/recipes", label: "Recipes" },
	{ to: "/grocery", label: "Grocery" },
] as const;

/**
 * The app frame: grainy paper, the wordmark, and the three tabs as a paper
 * strip with a sienna pill on the current one. The strip floats at the bottom
 * on phones and sits at the top from 720px.
 */
export function Shell({ children }: { children?: ReactNode }) {
	const { pathname } = useLocation();
	const { left } = useGrocery();
	const signedOut = useSignedOut();
	const refused = useRefused();
	const stopped = useStopped();
	const notice = refused ?? stopped;
	const offline = useOffline();
	const waiting = useApp((s) => s.waiting.length);
	const dropped = useApp((s) => s.dropped);
	const seenDropped = useApp((s) => s.seenDropped);
	const [moved, seenMoved] = useMoved();
	const household = useApp((s) => s.household);
	const name = useApp((s) => (s.you === null ? undefined : s.people[s.you]));
	const unused = useApp((s) => s.unused);
	const welcome = unused && waiting === 0 && !moved && !notice && pathname === "/";
	// A recipe is read without the tabs: its "Add to week" button takes their place.
	const cooking = pathname === "/cook";
	const tabs = !pathname.startsWith("/recipe/") && !cooking;
	return (
		<div className="paper-grain min-h-dvh bg-paper text-ink">
			<div
				className={`mx-auto flex min-h-dvh flex-col px-4 ${cooking ? "max-w-6xl" : "max-w-3xl"}`}
			>
				<header className="flex items-baseline gap-3 pt-4">
					<h1 className="font-bold font-mono text-sm tracking-tight">
						menu<span className="text-sienna">.lock</span>
					</h1>
					{PREVIEW ? (
						<span className="font-mono text-muted text-xs">preview · {PREVIEW}</span>
					) : null}
					{signedOut ? (
						// A real page load, not a route: it has to reach the login.
						<a
							href={SIGN_IN}
							className="-my-3 ml-auto inline-flex min-h-11 items-center font-mono text-sienna text-sm underline"
						>
							Sign in again
						</a>
					) : offline && !notice ? (
						<span role="status" className="ml-auto font-mono text-muted text-xs">
							{formatOffline(waiting)}
						</span>
					) : null}
					{tabs && pathname !== "/household" ? (
						<Link
							to="/household"
							className="-my-3 ml-auto inline-flex min-h-11 items-center font-mono text-sm"
						>
							Household
						</Link>
					) : null}
				</header>
				{moved && !notice ? (
					<div
						role="alert"
						className="mt-3 rounded-card border border-rule-soft bg-inset px-4 pt-3 font-mono text-sm shadow-card"
					>
						<p>{formatMoved(household)}</p>
						<button
							type="button"
							onClick={seenMoved}
							className="inline-flex min-h-11 items-center text-sienna underline"
						>
							OK
						</button>
					</div>
				) : null}
				{welcome ? (
					<section className="mt-3 rounded-card border border-rule-soft bg-inset px-4 py-3 font-mono text-sm shadow-card">
						<p className="font-bold">{formatWelcome(household, name)}</p>
						<p className="mt-2 text-muted">
							Nothing is planned yet. Tap a day to add a first meal. Only the people in your
							household see it.
						</p>
					</section>
				) : null}
				{dropped > 0 ? (
					<div
						role="alert"
						className="mt-3 rounded-card border border-rule-soft bg-inset px-4 pt-3 font-mono text-sm shadow-card"
					>
						<p>{formatDropped(dropped)}</p>
						<button
							type="button"
							onClick={seenDropped}
							className="inline-flex min-h-11 items-center text-sienna underline"
						>
							OK
						</button>
					</div>
				) : null}
				{notice && !signedOut ? (
					<div
						role="alert"
						className="mt-3 rounded-card border border-rule-soft bg-inset px-4 pt-3 font-mono text-sm shadow-card"
					>
						<p className="[overflow-wrap:anywhere]">{notice}</p>
						{refused ? (
							<>
								<p className="mt-2 text-muted">What you change here stays on this phone.</p>
								<a
									href={SIGN_OUT}
									className="inline-flex min-h-11 items-center text-sienna underline"
								>
									Use another address
								</a>
							</>
						) : (
							<p className="mt-2 mb-3 text-muted">
								What you change here stays on this phone until it can.
							</p>
						)}
					</div>
				) : null}

				{cooking ? null : <CookingStrip />}

				<nav
					hidden={!tabs}
					aria-label="Sections"
					className="fixed inset-x-0 bottom-0 z-10 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] wide:static wide:mt-3 wide:px-0 wide:pb-0"
				>
					<div className="vt-tabs mx-auto flex max-w-md rounded-card border border-rule-soft bg-inset p-1 shadow-lift wide:mx-0 wide:shadow-card">
						{TABS.map((tab) => {
							const current = pathname === tab.to;
							return (
								<Link
									key={tab.to}
									to={tab.to}
									viewTransition
									aria-current={current ? "page" : undefined}
									className={`relative flex min-h-11 flex-1 items-center justify-center font-mono text-sm ${current ? "text-on-sienna" : "text-muted"}`}
								>
									{current ? (
										<motion.span
											layoutId="tab-pill"
											transition={spring}
											className="absolute inset-0 rounded-[4px] bg-sienna"
										/>
									) : null}
									<span className="relative">
										{tab.label}
										{tab.to === "/grocery" && left > 0 ? (
											<>
												{" "}
												<Roll className="text-xs">{String(left)}</Roll>
												<span className="sr-only"> left to buy</span>
											</>
										) : null}
									</span>
								</Link>
							);
						})}
					</div>
				</nav>

				<main className={cooking ? "flex flex-1 flex-col pt-2" : "flex-1 pt-2 pb-28 wide:pb-10"}>
					{children ?? <Outlet />}
				</main>
			</div>
			<Toasts />
		</div>
	);
}
