import type { ListSheet, SheetCell } from "../types";

/** One line of a printed list as it comes on the paper. */
export interface SheetLine {
  kind: "group" | "row" | "total";
  /** The heading of a part. */
  text?: string;
  cells?: SheetCell[];
}

/** Every line of a list from top to bottom: the heading of each part, its rows, and the total. */
export function linesOf(sheet: ListSheet): SheetLine[] {
  return [
    ...sheet.groups.flatMap((g): SheetLine[] => [...(g.title ? [{ kind: "group" as const, text: g.title }] : []), ...g.rows.map((cells) => ({ kind: "row" as const, cells }))]),
    ...(sheet.total ? [{ kind: "total" as const, cells: sheet.total }] : []),
  ];
}

/**
 * Cuts a list into pages by the height of each line, as the browser drew it. `first` and `next` are the room for lines on the first page and on
 * each page after it. A heading never stands alone at the foot of a page, and a part that goes on over the page has its heading again, "(continued)".
 */
export function cutPages(lines: SheetLine[], heights: number[], first: number, next: number): SheetLine[][] {
  const pages: SheetLine[][] = [];
  let page: SheetLine[] = [];
  let left = first;
  let heading: { line: SheetLine; height: number } | null = null;
  const turn = () => {
    pages.push(page);
    page = [];
    left = next;
  };
  lines.forEach((line, i) => {
    const height = heights[i] ?? 0;
    if (line.kind === "group") heading = { line, height };
    // A heading needs room for the first row under it as well.
    const need = line.kind === "group" ? height + (heights[i + 1] ?? 0) : height;
    if (need > left && page.length > 0) {
      turn();
      if (line.kind === "row" && heading) {
        page.push({ kind: "group", text: `${heading.line.text} (continued)` });
        left -= heading.height;
      }
    }
    page.push(line);
    left -= height;
  });
  if (page.length > 0 || pages.length === 0) pages.push(page);
  return pages;
}
