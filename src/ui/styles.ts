/** Class names shared by the app's buttons and inputs (see the design rules). */

const base =
	"inline-flex min-h-11 items-center justify-center gap-2 rounded-card px-4 font-mono text-sm transition-[translate,box-shadow,filter] duration-100 active:translate-y-0.5 active:shadow-none hover:brightness-[1.03] disabled:opacity-40";

/** The main action of a screen or sheet. */
export const buttonPrimary = `${base} bg-sienna font-bold text-on-sienna shadow-key`;
/** Any other action: a paper button. */
export const buttonPaper = `${base} border border-rule-soft bg-inset text-ink shadow-key-paper`;
/** An action that removes something. */
export const buttonDanger = `${base} border border-rule-soft bg-inset text-danger shadow-key-paper`;
/** The main action where that removes something. */
export const buttonRemove = `${base} bg-danger font-bold text-on-sienna shadow-key-danger`;
/** A row in a sheet that does something when tapped. */
export const rowButton =
	"flex min-h-12 w-full items-center justify-between gap-3 border-rule-soft border-b text-left disabled:opacity-40";
/** A text field on paper. */
export const input =
	"h-11 w-full rounded-card border border-rule-soft bg-inset px-3 text-base shadow-[inset_0_1.5px_3px_-1px_var(--rule-soft)] placeholder:text-faint focus:outline-none focus-visible:border-sienna";
