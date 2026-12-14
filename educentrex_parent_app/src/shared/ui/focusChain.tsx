/**
 * The keyboard's Next key on a long form (2026-12-07, owner: "next field per nahi jata"): every text box of a page joins one chain, and
 * Next opens the box that sits below it on the screen (boxes come and go with the school's rules, so the order is read from where they
 * are, not from a list). The last box closes the keyboard.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { Keyboard, type TextInput } from 'react-native';

type Box = React.ComponentRef<typeof TextInput>;

interface Chain {
  join: (box: Box) => () => void;
  next: (from: Box) => void;
}

const ChainContext = createContext<Chain | null>(null);

const where = (box: Box) =>
  new Promise<{ x: number; y: number } | null>(resolve => {
    if (typeof box.measureInWindow !== 'function') {
      resolve(null);
      return;
    }
    box.measureInWindow((x, y, width, height) =>
      resolve(width || height ? { x, y } : null),
    );
  });

/** The box after `from`: the next one down, left to right on one line. */
export async function boxAfter(from: Box, boxes: Box[]): Promise<Box | null> {
  const places = await Promise.all(
    boxes.map(async box => ({ box, at: await where(box) })),
  );
  const here = places.find(p => p.box === from)?.at;
  if (!here) {
    return null;
  }
  const below = places
    .filter(
      (p): p is { box: Box; at: { x: number; y: number } } =>
        p.box !== from && !!p.at,
    )
    .filter(
      p =>
        p.at.y > here.y + 4 ||
        (Math.abs(p.at.y - here.y) <= 4 && p.at.x > here.x),
    )
    .sort((a, b) =>
      Math.abs(a.at.y - b.at.y) <= 4 ? a.at.x - b.at.x : a.at.y - b.at.y,
    );
  return below[0]?.box ?? null;
}

export function FocusChain({ children }: { children: React.ReactNode }) {
  const boxes = useRef(new Set<Box>());
  const join = useCallback((box: Box) => {
    boxes.current.add(box);
    return () => {
      boxes.current.delete(box);
    };
  }, []);
  const next = useCallback((from: Box) => {
    void boxAfter(from, [...boxes.current]).then(box => {
      if (box) {
        box.focus();
      } else {
        Keyboard.dismiss();
      }
    });
  }, []);
  const chain = useMemo(() => ({ join, next }), [join, next]);
  return (
    <ChainContext.Provider value={chain}>{children}</ChainContext.Provider>
  );
}

/**
 * Puts a text box in the page's chain. Spread what it gives on the TextInput: Next goes to the box below and the keyboard stays open.
 * A box that writes several lines keeps its Enter key.
 */
export function useChainLink(
  ref: React.RefObject<Box | null>,
  multiline?: boolean,
) {
  const chain = useContext(ChainContext);
  useEffect(() => {
    const box = ref.current;
    return chain && box && !multiline ? chain.join(box) : undefined;
  }, [chain, ref, multiline]);
  if (!chain || multiline) {
    return {};
  }
  return {
    returnKeyType: 'next' as const,
    submitBehavior: 'submit' as const,
    onSubmitEditing: () => {
      if (ref.current) {
        chain.next(ref.current);
      }
    },
  };
}
