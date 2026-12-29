/**
 * A page that changes what it shows without a new page opening (the next step of a form, another tab, "saved") starts again at its top:
 * the scroll view stays the same one, so it would otherwise stay where the last thing was scrolled to (2026-12-29, the owner).
 */
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
} from 'react';

const ScrollTopContext = createContext<() => void>(() => {});
export const ScrollTopProvider = ScrollTopContext.Provider;

/** Goes up a time at every press of a tab of the bottom bar: pages kept open there start at their top again. */
export const VisitContext = createContext(0);

/** Takes the page this is drawn in to its top: for a form that shows what is wrong above its boxes. */
export const useScrollTop = () => useContext(ScrollTopContext);

/** Runs `go` when `value` changes, not when it is first drawn. */
export function useOnChange(value: unknown, go: () => void) {
  const last = useRef(value);
  useLayoutEffect(() => {
    if (last.current !== value) {
      last.current = value;
      go();
    }
  });
}

/** Put inside a page: whenever `value` changes, the page goes to its top. */
export function TopOn({ value }: { value: string | number | boolean | null }) {
  useOnChange(value, useScrollTop());
  return null;
}
