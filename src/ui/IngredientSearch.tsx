import { useMemo, useState } from "react";
import { type Dictionary, foodsOf, lookup } from "../lib/data";
import { suggest } from "../lib/extras";
import { capitalize } from "../lib/grocery";
import { FoodArt } from "./Art";
import { input, rowButton } from "./styles";

type SearchProps = {
	/** The field's label: "Use instead" when swapping, "Add an ingredient" when adding. */
	label: string;
	/** Keys already there: shown, but not offered again. */
	exclude: ReadonlySet<string>;
	/** What those say: "in this meal". */
	taken: string;
	/** What there is. */
	dictionary: Dictionary;
	onPick: (key: string) => void;
	/** Use what was typed as it is: an ingredient that is not in the list. Left out where it must be in it. */
	onFree?: (name: string) => void;
	/** Make an ingredient of what was typed. */
	onNew?: (name: string) => void;
	autoFocus?: boolean;
};

/**
 * Pick an ingredient by typing: the matching ones from the list appear as you
 * type (typos forgiven), and what you typed can be used as it is. One the meal
 * already has is shown as such, so a search never comes up empty for no reason.
 */
export function IngredientSearch(props: SearchProps) {
	const { label, exclude, taken, dictionary, onPick, onFree, onNew } = props;
	const autoFocus = props.autoFocus ?? false;
	// Toilet paper doesn't go in a stew.
	const foods = useMemo(() => foodsOf(dictionary), [dictionary]);
	const [text, setText] = useState("");
	const typed = capitalize(text.trim());
	const found = suggest(foods, text, 6);
	// Already in the list under that very name: no need to offer it as typed.
	const listed = typed !== "" && lookup(foods, typed) !== null;
	const unlisted = typed !== "" && !listed;
	const free = unlisted && (onFree ?? onNew);
	return (
		<div>
			<input
				value={text}
				onChange={(event) => setText(event.target.value)}
				placeholder="Type an ingredient"
				aria-label={label}
				autoComplete="off"
				autoCapitalize="none"
				enterKeyHint="done"
				// biome-ignore lint/a11y/noAutofocus: the screen was opened to type into this field
				autoFocus={autoFocus}
				onKeyDown={(event) => {
					if (event.key !== "Enter") return;
					const first = found.find((f) => !exclude.has(f.key));
					if (first) onPick(first.key);
					else if (free) free(typed);
				}}
				className={input}
			/>
			{found.length > 0 || free ? (
				<ul
					aria-label="Suggestions"
					className="mt-2 rounded-card border border-rule-soft bg-inset px-3 shadow-card"
				>
					{found.map((s) => (
						<li key={s.key}>
							<button
								type="button"
								disabled={exclude.has(s.key)}
								onClick={() => onPick(s.key)}
								className={`${rowButton} last:border-b-0`}
							>
								<FoodArt name={s.key} />
								<span className="min-w-0 flex-1">{s.name}</span>
								<span className="font-mono text-muted text-xs">
									{exclude.has(s.key) ? taken : s.aisle}
								</span>
							</button>
						</li>
					))}
					{free ? (
						<li>
							<button
								type="button"
								onClick={() => free(typed)}
								className={`${rowButton} last:border-b-0`}
							>
								<span className="min-w-0 truncate">
									{onNew ? "New: " : "Use "}“{typed}”
								</span>
								<span className="shrink-0 font-mono text-muted text-xs">
									{onNew ? "not in the list" : "as typed"}
								</span>
							</button>
						</li>
					) : null}
				</ul>
			) : null}
			{unlisted && onFree ? (
				<p className="mt-2 font-mono text-muted text-xs">
					Not in the ingredient list: it goes on the grocery list as typed, under Other, and is not
					added up.
				</p>
			) : null}
		</div>
	);
}
