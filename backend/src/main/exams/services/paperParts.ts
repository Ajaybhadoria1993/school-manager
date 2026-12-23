import { nameKeyOf } from "../../tenants/services/tenantFactory";
import type { MarkLine } from "./marksLines";

/** One line of a paper (2026-12-23): "Written" out of 80, or "Rhymes" with a grade only (`max` null). */
export interface PaperPart {
  name: string;
  max: number | null;
}

/** What a paper is out of when it has lines: what they add up to; null when every line takes a grade only (nothing to add up). */
export const totalOfParts = (parts: readonly PaperPart[]): number | null => {
  const numbers = parts.filter((p): p is { name: string; max: number } => p.max !== null);
  return numbers.length === 0 ? null : numbers.reduce((total, p) => total + p.max, 0);
};

/** The lines marks are entered on for a paper: its own lines (two or more), else none: the paper is one box. */
export const linesOfPaper = (paper: { parts?: readonly PaperPart[] | null }): MarkLine[] => {
  const parts = paper.parts ?? [];
  return parts.length >= 2 ? parts.map((p) => ({ name: p.name, max: p.max ?? null })) : [];
};

/** The same lines, as the paper keeps them: same names, same order, same marks. */
export const samePartsOf = (a: readonly PaperPart[] | null | undefined, b: readonly PaperPart[] | null | undefined): boolean => {
  const x = a ?? [];
  const y = b ?? [];
  return x.length === y.length && x.every((p, i) => nameKeyOf(p.name) === nameKeyOf(y[i].name) && (p.max ?? null) === (y[i].max ?? null));
};
