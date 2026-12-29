/**
 * Where a page is scrolled to when what it shows changes without a new page opening (2026-12-29, the owner). The scroll view stays the
 * same one, so it would otherwise stay where the last thing was scrolled to:
 *  - the next step of a form, another tab, "saved": the page starts at its top (TopOn, useScrollTop);
 *  - a form that is refused: the page goes to the first box in red (useToWrong, or useRefusals with ToWrong). Boxes say they are wrong
 *    with WrongSpot; the shared ones (AppTextInput, ChoiceField, ChipsField, DateField) do it themselves.
 */
import React, {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View } from 'react-native';

export type Spot = React.ComponentRef<typeof View>;

interface PageScroll {
  toTop: () => void;
  /** `orTop`: with no box in red the page goes to its top, where the form says what is wrong. */
  toWrong: (orTop?: boolean) => void;
  /** A box in red joins, and leaves when it is right again. */
  join: (spot: Spot) => () => void;
}

const PageScrollContext = createContext<PageScroll>({
  toTop: () => {},
  toWrong: () => {},
  join: () => () => {},
});
export const PageScrollProvider = PageScrollContext.Provider;

/** Goes up a time at every press of a tab of the bottom bar: pages kept open there start at their top again. */
export const VisitContext = createContext(0);

/** For a part drawn inside a page. */
export const useScrollTop = () => useContext(PageScrollContext).toTop;
export const useToWrong = () => useContext(PageScrollContext).toWrong;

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

/** For a screen that draws the page itself: call `refuse` when the form is refused, and give `refusals` to ToWrong inside the page. */
export function useRefusals(): [number, () => void] {
  const [refusals, setRefusals] = useState(0);
  return [refusals, () => setRefusals(n => n + 1)];
}

/** Put inside a page: at every refusal the page goes to its first box in red. */
export function ToWrong({
  refusals,
  orTop,
}: {
  refusals: number;
  orTop?: boolean;
}) {
  const toWrong = useToWrong();
  useOnChange(refusals, () => toWrong(orTop));
  return null;
}

/** Marks the top of the box it is put in as wrong. It takes no room. */
export function WrongSpot({ on }: { on: boolean }) {
  return on ? <Mark /> : null;
}

function Mark() {
  const { join } = useContext(PageScrollContext);
  const ref = useRef<Spot>(null);
  useLayoutEffect(
    () => (ref.current ? join(ref.current) : undefined),
    [join],
  );
  return (
    <View
      ref={ref}
      collapsable={false}
      pointerEvents="none"
      style={styles.mark}
    />
  );
}

/** Where on the screen it is now. */
const heightOf = (spot: Spot) =>
  new Promise<number>(resolve => {
    spot.measureInWindow((_x, y) => resolve(y));
  });

/** How far below the start of the page the first of them is; null when there is none. */
export async function firstBelow(
  start: Spot,
  spots: Spot[],
): Promise<number | null> {
  if (spots.length === 0) {
    return null;
  }
  const [from, ...at] = await Promise.all([start, ...spots].map(heightOf));
  return Math.min(...at) - from;
}

const styles = StyleSheet.create({
  mark: { position: 'absolute', top: 0, left: 0, width: 1, height: 1 },
});
