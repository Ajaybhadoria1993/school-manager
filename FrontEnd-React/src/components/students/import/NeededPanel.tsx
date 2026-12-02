import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import type { ColumnChoice } from "../../../utils/studentImport";
import { Button } from "../../ui/Button";
import { ValueBox } from "./PreviewPanels";

/** A mandatory detail some rows of the file leave empty: its box (for a value that fills them all) and how many rows. */
export interface NeededDetail extends ColumnChoice {
  rows: number;
  /** One value may be right for many students (a category, a city); a name or a number of a parent is typed row by row. */
  together: boolean;
}

function NeededLine({ detail, onFill }: { detail: NeededDetail; onFill: (key: string, value: string) => void }) {
  const [value, setValue] = useState("");
  const clean = value.trim();
  return (
    <li className="grid items-center gap-x-3 gap-y-1.5 sm:grid-cols-[minmax(0,15rem)_minmax(0,18rem)_auto]">
      <p className="min-w-0 text-sm text-foreground">
        <span className="font-semibold">{detail.label}</span>{" "}
        <span className="text-foreground-muted">
          · {detail.rows} row{detail.rows === 1 ? "" : "s"} empty
        </span>
      </p>
      {detail.together ? (
        <>
          <ValueBox choice={detail} value={value} onChange={setValue} placeholder={detail.list ? "Choose one" : "Type one value"} />
          <Button
            size="sm"
            variant="outline"
            className="justify-self-start"
            disabled={!clean}
            aria-label={`Fill ${detail.label} in ${detail.rows} row${detail.rows === 1 ? "" : "s"}`}
            onClick={() => {
              onFill(detail.value, clean);
              setValue("");
            }}
          >
            Fill {detail.rows}
          </Button>
        </>
      ) : (
        <p className="text-xs text-foreground-muted sm:col-span-2">Type it in the table, in the red boxes.</p>
      )}
    </li>
  );
}

/**
 * What the school made mandatory (Manage fields) and the file leaves empty, detail by detail, above the table: one value fills every
 * empty box of a detail at once (boxes that have an answer are left as they are).
 */
export function NeededPanel({ details, onFill }: { details: NeededDetail[]; onFill: (key: string, value: string) => void }) {
  if (details.length === 0) return null;
  return (
    <section aria-label="Fill what your school needs" className="fade-in rounded-2xl border border-warning-line bg-warning-soft/60 p-4">
      <p className="flex items-center gap-2 text-sm font-bold text-warning">
        <TriangleAlert className="size-4 shrink-0" aria-hidden />
        Your school needs these details: fill them, one value for every empty row or in the table
      </p>
      <ul className="mt-3 max-h-72 space-y-2.5 overflow-y-auto pr-1">
        {details.map((detail) => (
          <NeededLine key={detail.value} detail={detail} onFill={onFill} />
        ))}
      </ul>
    </section>
  );
}
