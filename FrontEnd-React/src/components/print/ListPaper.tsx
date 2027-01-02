import type { CSSProperties } from "react";
import type { ListSheet, SheetCell } from "../../types";
import type { SheetLine } from "../../utils/sheetPages";
import { PAPER_EDGE, SIZES, paperSize } from "./paper";

const LINE = "1px solid #999";
const GREY = "#f1f5f9";
const said = (cell: SheetCell) => (cell === null ? "–" : cell);

export function PaperHead({ school, sheet }: { school: string; sheet: ListSheet }) {
  return (
    <header data-part="head" style={{ borderBottom: "2px solid #111", paddingBottom: 10, marginBottom: 12, textAlign: "center" }}>
      <div style={{ fontSize: 20, fontWeight: 700 }}>{school}</div>
      <div style={{ marginTop: 4, fontSize: 15, fontWeight: 700 }}>{sheet.title}</div>
      {sheet.lines?.map((line) => (
        <div key={line} style={{ marginTop: 2, fontSize: 12.5, color: "#555" }}>
          {line}
        </div>
      ))}
    </header>
  );
}

export function PaperNotes({ notes }: { notes: string[] }) {
  return (
    <div data-part="notes" style={{ paddingTop: 10, fontSize: 12 }}>
      {notes.map((note) => (
        <p key={note} style={{ margin: "0 0 3px" }}>
          {note}
        </p>
      ))}
    </div>
  );
}

/** The table of a page. `widths`: the columns as they were measured over the whole list, so that they stand alike on every page. */
export function PaperTable({ sheet, lines, size, widths }: { sheet: ListSheet; lines: SheetLine[]; size: number; widths?: number[] }) {
  const { font, pad } = SIZES[size];
  const box = (i: number, more?: CSSProperties): CSSProperties => {
    const column = sheet.columns[i];
    return { border: LINE, padding: pad, textAlign: column.align ?? "left", verticalAlign: "top", fontWeight: column.bold ? 700 : 400, background: column.shade ? GREY : undefined, whiteSpace: column.whole && size < SIZES.length - 1 ? "nowrap" : undefined, ...more };
  };
  return (
    <table style={{ borderCollapse: "collapse", width: widths ? widths.reduce((a, b) => a + b, 0) : "100%", tableLayout: widths ? "fixed" : "auto", fontSize: font, lineHeight: 1.3, overflowWrap: size === SIZES.length - 1 ? "anywhere" : "break-word" }}>
      {widths && (
        <colgroup>
          {widths.map((w, i) => (
            <col key={i} style={{ width: w }} />
          ))}
        </colgroup>
      )}
      <thead data-part="columns">
        <tr>
          {sheet.columns.map((c, i) => (
            <th key={i} scope="col" style={box(i, { background: GREY, fontWeight: 700, verticalAlign: "bottom", whiteSpace: "normal" })}>
              {c.label}
              {c.sub && <span style={{ display: "block", fontWeight: 400 }}>{c.sub}</span>}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {lines.map((line, at) =>
          line.kind === "group" ? (
            <tr key={at} data-part="line">
              <th colSpan={sheet.columns.length} scope="rowgroup" style={{ border: LINE, padding: pad, textAlign: "left", fontWeight: 700, background: GREY }}>
                {line.text}
              </th>
            </tr>
          ) : (
            <tr key={at} data-part="line">
              {line.cells!.map((cell, i) => (
                <td key={i} style={box(i, line.kind === "total" ? { background: GREY, fontWeight: 700 } : undefined)}>
                  {said(cell)}
                </td>
              ))}
            </tr>
          )
        )}
      </tbody>
    </table>
  );
}

/** One A4 page of a list, at its true size: the school and the title on the first, the columns on every one, the page's number at the foot. */
export function ListPage({ sheet, school, lines, size, widths, first, last, foot }: { sheet: ListSheet; school: string; lines: SheetLine[]; size: number; widths?: number[]; first: boolean; last: boolean; foot: [string, string] }) {
  return (
    <section className="print-page" style={{ position: "relative", boxSizing: "border-box", ...paperSize(sheet.wide), padding: PAPER_EDGE, overflow: "hidden", background: "white", color: "#111", fontFamily: "sans-serif" }}>
      {first && <PaperHead school={school} sheet={sheet} />}
      {lines.length > 0 && <PaperTable sheet={sheet} lines={lines} size={size} widths={widths} />}
      {last && sheet.notes && sheet.notes.length > 0 && <PaperNotes notes={sheet.notes} />}
      <footer style={{ position: "absolute", left: PAPER_EDGE, right: PAPER_EDGE, bottom: PAPER_EDGE - 14, display: "flex", justifyContent: "space-between", gap: 16, fontSize: 10.5, color: "#555" }}>
        <span>{foot[0]}</span>
        <span>{foot[1]}</span>
      </footer>
    </section>
  );
}
