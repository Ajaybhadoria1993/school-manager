import { useCallback, useState } from "react";
import { Download, Printer } from "lucide-react";
import { useAppSelector } from "../../redux/hooks";
import type { ListSheet } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { pdfName } from "../../utils/downloadPdf";
import { Button } from "../ui/Button";
import { useToast } from "../ui/toast-context";
import { ListPrinter } from "./ListPrinter";

/**
 * Print and Download PDF of a list, the same two buttons and the same paper everywhere (docs/printing.md). `make` is asked when one is pressed: what
 * is on the screen, or a read of the whole list when the screen shows a page of it. Several sheets are printed one after the other; they lie the same way.
 */
export function PrintButtons({ make, disabled = false }: { make: () => ListSheet[] | Promise<ListSheet[]>; disabled?: boolean }) {
  const school = useAppSelector((state) => state.auth.tenant?.name) ?? "";
  const { push } = useToast();
  const [job, setJob] = useState<{ as: "print" | "pdf"; sheets: ListSheet[] | null } | null>(null);
  const done = useCallback(() => setJob(null), []);
  const notMade = useCallback(() => push("error", "Could not make the PDF. Please try again."), [push]);

  async function start(as: "print" | "pdf") {
    setJob({ as, sheets: null });
    try {
      const sheets = await make();
      if (sheets.every((s) => s.groups.every((g) => g.rows.length === 0))) {
        push("info", "Nothing to print here.");
        setJob(null);
      } else setJob({ as, sheets });
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not make the list. Please try again.");
      setJob(null);
    }
  }

  const name = (sheets: ListSheet[]) => pdfName([sheets[0].title, sheets[0].lines?.[0]].filter(Boolean).join(" "));
  return (
    <>
      <Button size="sm" variant="outline" disabled={disabled || job !== null} loading={job?.as === "print" && !job.sheets} onClick={() => void start("print")}>
        {!(job?.as === "print" && !job.sheets) && <Printer className="size-4" aria-hidden />}
        Print
      </Button>
      <Button size="sm" variant="outline" disabled={disabled || job !== null} loading={job?.as === "pdf"} onClick={() => void start("pdf")}>
        {job?.as !== "pdf" && <Download className="size-4" aria-hidden />}
        Download PDF
      </Button>
      {job?.sheets && <ListPrinter sheets={job.sheets} school={school} as={job.as} fileName={name(job.sheets)} onDone={done} onError={notMade} />}
    </>
  );
}
