import { useRef, useState } from "react";
import { Link } from "react-router";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { PageBackNav } from "../../components/ui/PageBackNav";
import { useToast } from "../../components/ui/toast-context";
import { MAX_IMPORT_FILE_MB } from "../../constants/students";
import { modeLabel } from "../../constants/fees";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useEnterFeeUploadMutation, useReadFeeUploadMutation } from "../../redux/api/feesApi";
import { useDownloadSheetMutation } from "../../redux/api/studentsApi";
import type { UploadRead, UploadResult } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { countWords, rupees } from "../../utils/fees";
import { cn } from "../../utils/helpers";
import { fileProblem } from "../../utils/studentImport";
import { LeaveGuard } from "../../components/ui/LeaveGuard";

const TH = "whitespace-nowrap px-3 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-foreground-muted";
const TD = "whitespace-nowrap px-3 py-2";

/**
 * Upload paid fees (`/fees/students/upload`): the sample Excel with the school's students, then the filled file read and checked row by row,
 * and the good rows entered, a receipt each. The same file again adds nothing twice.
 */
export default function UploadPaidFeesPage() {
  const readOnly = useReadOnlyYear();
  const { push } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [sheet, setSheet] = useState<UploadRead | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [download, downloading] = useDownloadSheetMutation();
  const [read, reading] = useReadFeeUploadMutation();
  const [enter, entering] = useEnterFeeUploadMutation();

  function sample() {
    download({ url: "/fees/collection/template", fallbackName: "paid-fees.xlsx" })
      .unwrap()
      .catch((err) => push("error", getApiError(err)?.message ?? "Could not download the sample file."));
  }

  async function take(file: File | undefined) {
    if (!file) return;
    setProblem(null);
    setResult(null);
    setSheet(null);
    const wrong = fileProblem(file, MAX_IMPORT_FILE_MB);
    if (wrong) return setProblem(wrong);
    const body = new FormData();
    body.append("file", file);
    try {
      setSheet((await read(body).unwrap()).data);
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not read the file. Please try again.");
    }
  }

  async function add() {
    if (!sheet) return;
    setProblem(null);
    try {
      const done = (await enter(sheet.rows.map((r) => r.raw)).unwrap()).data;
      setResult(done);
      setSheet(null);
      push("success", `${countWords(done.added, "payment")} added`);
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not add the payments. Please try again.");
    }
  }

  return (
    <div className="space-y-5">
      <LeaveGuard when={!!sheet && sheet.counts.ready > 0}>
        <p>The payments of this file are not added yet. If you leave now, you have to upload it again.</p>
      </LeaveGuard>
      <header className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <FileSpreadsheet className="size-5" aria-hidden />
        </span>
        <div>
          <h1 className="text-page-heading">Upload paid fees</h1>
          <p className="text-sm text-foreground-muted">Bring money already paid into the software from Excel</p>
          <PageBackNav className="mt-2" crumbs={[{ label: "Student fees", to: "/fees/students" }, { label: "Upload paid fees" }]} />
        </div>
      </header>

      <Card className="flex flex-wrap items-center gap-3 p-4">
        <Button variant="outline" onClick={sample} loading={downloading.isLoading}>
          <Download className="size-4" aria-hidden />
          Download sample
        </Button>
        <p className="text-sm text-foreground-muted">Write Amount paid, Paid on and Payment mode, then upload it.</p>
        <input
          ref={input}
          type="file"
          accept=".xlsx,.csv"
          aria-label="Choose the filled file"
          className="sr-only"
          onChange={(e) => {
            void take(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <Button className="ml-auto" disabled={readOnly} loading={reading.isLoading} onClick={() => input.current?.click()}>
          <Upload className="size-4" aria-hidden />
          Choose file
        </Button>
      </Card>

      {problem && (
        <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-semibold text-danger">
          {problem}
        </p>
      )}

      {sheet && (
        <section aria-label="Rows of the file" className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="success">{`${sheet.counts.ready} ready`}</Badge>
            {sheet.counts.already > 0 && <Badge tone="neutral">{`${sheet.counts.already} already entered`}</Badge>}
            {sheet.counts.problems > 0 && <Badge tone="danger">{`${sheet.counts.problems} with a problem`}</Badge>}
            <span className="text-sm text-foreground-muted">{sheet.fileName}</span>
            <Button className="ml-auto" disabled={sheet.counts.ready === 0} loading={entering.isLoading} onClick={() => void add()}>
              {sheet.counts.ready === 0 ? "Nothing to add" : `Add ${countWords(sheet.counts.ready, "payment")}`}
            </Button>
          </div>
          <Card className="overflow-x-auto">
            <table aria-label="Rows" className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border bg-background">
                  <th scope="col" className={TH}>Row</th>
                  <th scope="col" className={TH}>Student</th>
                  <th scope="col" className={cn(TH, "text-right")}>Amount</th>
                  <th scope="col" className={TH}>Paid on</th>
                  <th scope="col" className={TH}>Paid by</th>
                  <th scope="col" className={TH}>Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-muted">
                {sheet.rows.map((r) => (
                  <tr key={r.row} className={cn(r.status === "problem" && "bg-danger-soft/50")}>
                    <td className={TD}>{r.row}</td>
                    <th scope="row" className="px-3 py-2 text-left font-semibold">
                      {r.name ?? r.raw.admissionNumber}
                      <span className="block text-xs font-normal text-foreground-muted">{[r.classLabel, r.admissionNumber].filter(Boolean).join(" · ")}</span>
                    </th>
                    <td className={cn(TD, "text-right tabular-nums")}>{r.amount === null ? r.raw.amount : rupees(r.amount)}</td>
                    <td className={TD}>{r.paidOn ? formatDay(r.paidOn) : r.raw.paidOn || "-"}</td>
                    <td className={TD}>
                      {r.mode ? modeLabel(r.mode) : r.raw.mode}
                      {r.reference && <span className="block text-xs text-foreground-muted">{r.reference}</span>}
                    </td>
                    <td className="px-3 py-2">
                      {r.status === "ready" && <Badge tone="success">Ready</Badge>}
                      {r.status === "already" && <Badge tone="neutral">Already entered</Badge>}
                      {r.status === "problem" && <span className="text-sm font-semibold text-danger">{r.problem}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </section>
      )}

      {result && (
        <Card className="space-y-3 p-5">
          <h2 className="text-section-heading">{`${countWords(result.added, "payment")} added: ${rupees(result.amount)}`}</h2>
          {result.skipped > 0 && <p className="text-sm text-foreground-muted">{`${countWords(result.skipped, "row")} already entered before`}</p>}
          {result.failed.length > 0 && (
            <ul aria-label="Rows not added" className="space-y-1 text-sm font-semibold text-danger">
              {result.failed.map((f) => (
                <li key={f.row}>{`Row ${f.row}: ${f.message}`}</li>
              ))}
            </ul>
          )}
          <Link to="/fees/students" className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-white">
            Open Student fees
          </Link>
        </Card>
      )}
    </div>
  );
}
