import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "../../utils/helpers";
import { maskDayInput } from "../../utils/studentImport";

/**
 * One box of an upload's table (students, teachers). It holds the text being typed itself (so a space or the caret is never moved under
 * the person's hands) and takes the table's value again only when that changes from outside (a column added, a change shaped by the page).
 *  - A box that is red is handed to the page the moment what is typed is right (`fixes`), so its red goes while the cursor is still in it,
 *    as typed (not shaped); a box that is fine waits until it is left, so nothing flashes red at every letter of a number being typed.
 *  - A list box (`choiceOf`) is kept as soon as it holds one of its choices, and waits while the word could still go on into another.
 *  - Leaving it keeps the change (the page then shapes it: a mobile number as 10 digits). Enter keeps it and goes down; Escape puts the
 *    box back as it was when the person came into it.
 */
export function GridBox({
  index,
  column,
  label,
  value,
  list,
  date,
  muted,
  messages,
  fixes,
  choiceOf,
  onKeep,
  onEnter,
  at,
  placeholder,
}: {
  index: number;
  column: number;
  label: string;
  value: string;
  list?: string;
  date?: boolean;
  /** The column is not uploaded: its boxes are grey. */
  muted: boolean;
  messages?: string[];
  /** Whether what is typed would take this box's problem away. */
  fixes?: (typed: string) => boolean;
  /**
   * A list box: the choice the typed word is (kept at once), null while it could still go on into another choice (wait), undefined for
   * any other word. `picked`: it came from the browser's list in one change, not typed letter by letter.
   */
  choiceOf?: (typed: string, picked: boolean) => string | null | undefined;
  /** `live`: kept while typing, as typed (not shaped yet). */
  onKeep: (value: string, live: boolean) => void;
  onEnter: () => void;
  /** The row and column, for a page that puts the person in this box. */
  at?: string;
  placeholder?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setText(value);
  }
  // What the box held when the person came into it (Escape puts it back).
  const start = useRef(value);
  // Kept while typing and not shaped yet: leaving the box keeps it once more, shaped.
  const loose = useRef(false);
  // Escape has put the box back: the blur that follows keeps nothing.
  const cancelled = useRef(false);
  // Where the caret goes after a day typed in the box is shaped.
  const caret = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (caret.current === null) return;
    input.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });

  function change(e: React.ChangeEvent<HTMLInputElement>) {
    const typed = e.target.value;
    let next = typed;
    if (date) {
      // A day typed in a box is shaped as DD-MM-YYYY, the caret staying after the same digit.
      next = maskDayInput(typed);
      if (next !== typed) {
        const digitsBefore = typed.slice(0, e.target.selectionStart ?? typed.length).replace(/\D/g, "").length;
        let after = 0;
        for (let digits = 0; after < next.length && digits < digitsBefore; after++) if (/\d/.test(next[after])) digits++;
        caret.current = after;
      }
    }
    setText(next);
    const native = e.nativeEvent as InputEvent;
    const choice = choiceOf?.(next, !(native instanceof InputEvent) || native.inputType === "insertReplacementText");
    if (typeof choice === "string") {
      loose.current = false;
      onKeep(choice, false);
    } else if (choice !== null && messages && fixes?.(next)) {
      loose.current = true;
      onKeep(next, true);
    }
  }

  function keyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      cancelled.current = true;
      loose.current = false;
      setText(start.current);
      // Back as it was, as it was (not shaped again).
      if (value !== start.current) onKeep(start.current, true);
      e.currentTarget.blur();
    } else if (e.key === "Enter") {
      e.preventDefault();
      e.currentTarget.blur();
      onEnter();
    }
  }

  return (
    // A box that needs a fix: a red border, and what is wrong under it.
    <div className={cn(messages && "m-0.5 rounded-md bg-danger-soft/50 ring-2 ring-inset ring-danger")}>
      <input
        ref={input}
        value={text}
        data-cell={`${index}:${column}`}
        data-at={at}
        list={list}
        placeholder={placeholder ?? (date ? "DD-MM-YYYY" : undefined)}
        aria-label={label}
        aria-invalid={messages ? true : undefined}
        title={messages?.join("\n")}
        onFocus={() => {
          start.current = value;
        }}
        onChange={change}
        onBlur={() => {
          if (cancelled.current) {
            cancelled.current = false;
            return;
          }
          if (text !== value || loose.current) {
            loose.current = false;
            onKeep(text, false);
          }
        }}
        onKeyDown={keyDown}
        className={cn(
          // scroll-mb: a box scrolled to the bottom stays clear of the end of the page; scroll-mt: below the page's top bar.
          "h-10 w-full min-w-0 scroll-mb-28 scroll-mt-4 bg-transparent px-2.5 text-sm text-foreground outline-none transition-colors placeholder:text-foreground-muted/50 focus:bg-surface focus:ring-2 focus:ring-inset focus:ring-primary/40",
          muted && "text-foreground-muted",
          messages && "h-9 font-semibold text-danger"
        )}
      />
      {messages && <p className="px-2.5 pb-1.5 text-[11px] font-medium leading-snug text-danger">{messages.join(" · ")}</p>}
    </div>
  );
}
