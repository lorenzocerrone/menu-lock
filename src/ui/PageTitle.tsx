/** The heading of a page: its name, and a mono caption on the right ("8 meals · 14 days"). */
export function PageTitle({ children, caption }: { children: string; caption?: string }) {
	return (
		<header className="flex items-end justify-between gap-3 pt-5 pb-5">
			<h2 className="font-bold text-4xl tracking-tight">{children}</h2>
			{caption ? <p className="pb-1 text-right font-mono text-muted text-xs">{caption}</p> : null}
		</header>
	);
}
