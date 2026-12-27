import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

type Box = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

function valueOf(box: Box): string {
  if (box instanceof HTMLInputElement && (box.type === "checkbox" || box.type === "radio")) return String(box.checked);
  // The Select of the app keeps a hidden <select> beside its button, with several values in the many-choice one.
  return box instanceof HTMLSelectElement ? [...box.selectedOptions].map((o) => o.value).join("\n") : box.value;
}
/** A box that only narrows a list, or an "I am sure" tick (`data-not-typed`), is nothing to lose. */
const counts = (box: Box) => box.dataset.notTyped === undefined && box.type !== "search" && !/search|find/i.test(`${box.getAttribute("placeholder") ?? ""} ${box.getAttribute("aria-label") ?? ""}`);

/**
 * Whether something was typed or chosen in a dialog, whatever its form is made of: each box's value is noted just before the person first
 * touches the dialog, and compared when it is closed. A box put back as it was, or emptied by its own Add, is not a change.
 */
export function useTypedCheck() {
  const first = useRef(new Map<Box, string>());
  const [touched, setTouched] = useState(false);
  const note = useCallback((e: PointerEvent<HTMLElement> | KeyboardEvent<HTMLElement>) => {
    for (const box of e.currentTarget.querySelectorAll<Box>("input, textarea, select")) if (!first.current.has(box)) first.current.set(box, valueOf(box));
    setTouched(true);
  }, []);
  const isTyped = useCallback(() => [...first.current].some(([box, was]) => box.isConnected && counts(box) && valueOf(box) !== was), []);
  return { touched, isTyped, watch: { onPointerDownCapture: note, onKeyDownCapture: note } };
}
