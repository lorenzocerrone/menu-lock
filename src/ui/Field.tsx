import type { ComponentProps } from "react";
import { input } from "./styles";

type Props = {
	label: string;
	value: string;
	onChange: (value: string) => void;
	/** What is typed can't be used. */
	wrong?: boolean;
	/** In a row with others. */
	className?: string;
};

const caption = "mb-1 block font-mono text-muted text-xs";
const edge = (wrong: boolean) => (wrong ? "border-danger" : "");

/** A labelled text field. */
export function Field({
	label,
	value,
	onChange,
	wrong = false,
	className = "",
	...rest
}: Props & Omit<ComponentProps<"input">, "value" | "onChange" | "className">) {
	return (
		<label className={`block min-w-0 ${className}`}>
			<span className={caption}>{label}</span>
			<input
				autoComplete="off"
				{...rest}
				value={value}
				onChange={(event) => onChange(event.target.value)}
				aria-invalid={wrong}
				className={`${input} ${edge(wrong)}`}
			/>
		</label>
	);
}

/** The same for a few sentences: it grows with them. */
export function TextArea({ label, value, onChange, wrong = false }: Props) {
	return (
		<label className="block">
			<span className={caption}>{label}</span>
			<textarea
				value={value}
				onChange={(event) => onChange(event.target.value)}
				aria-invalid={wrong}
				rows={3}
				className={`${input} field-sizing-content block h-auto min-h-22 resize-none py-2.5 ${edge(wrong)}`}
			/>
		</label>
	);
}

/** A question answered with yes or no. */
export function YesNo({
	label,
	value,
	onChange,
}: {
	label: string;
	value: boolean;
	onChange: (value: boolean) => void;
}) {
	return (
		<label className="flex min-h-11 items-center justify-between gap-3 font-mono text-sm">
			{label}
			<input
				type="checkbox"
				checked={value}
				onChange={(event) => onChange(event.target.checked)}
				className="size-6 shrink-0 accent-sienna"
			/>
		</label>
	);
}
