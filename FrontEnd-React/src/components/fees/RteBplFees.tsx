import { useNavigate } from "react-router";
import { ArrowRight, HandCoins, Pencil } from "lucide-react";
import { useGetStudentFeesQuery } from "../../redux/api/feesApi";
import { countWords, rupees } from "../../utils/fees";
import { cn } from "../../utils/helpers";
import { StudentTags } from "../students/StudentTags";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";

const TH = "whitespace-nowrap px-4 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-foreground-muted";
const NUM = "whitespace-nowrap px-4 py-2.5 text-right tabular-nums";

/**
 * Fee structure: the RTE and BPL students, apart from the others (2027-01-01, the owner: what they pay differs, and the school should see
 * them where it sets the fees). Of a class: each with their own fees and Change fees. Of every class: how many, and the way to them.
 * Nothing when there is none.
 */
export function RteBplFees({ classId, mayChange }: { classId?: string; mayChange: boolean }) {
  const navigate = useNavigate();
  const data = useGetStudentFeesQuery({ classId, mark: "any" }).currentData?.data;
  const rows = data?.items ?? [];
  if (!data || rows.length === 0) return null;
  const seeAll = (
    <Button variant="outline" size="sm" onClick={() => void navigate(`/fees/students?show=rteBpl${classId ? `&class=${classId}` : ""}`)}>
      See students
      <ArrowRight className="size-4" aria-hidden />
    </Button>
  );
  return (
    <section aria-label="RTE and BPL students" className="overflow-hidden rounded-[var(--radius-card)] border border-warning-line bg-surface shadow-card">
      <div className="flex flex-wrap items-center gap-3 bg-warning-soft px-4 py-3">
        <span aria-hidden className="flex size-8 items-center justify-center rounded-lg bg-surface text-warning">
          <HandCoins className="size-4" />
        </span>
        <h3 className="text-sm font-bold text-foreground">RTE / BPL students</h3>
        <Badge tone="warning">{countWords(data.count, "student")}</Badge>
        {(!classId || data.count > rows.length) && <span className="ml-auto">{seeAll}</span>}
      </div>
      {classId && (
        <div className="overflow-x-auto">
          <table aria-label="Fees of RTE and BPL students" className="w-full min-w-[40rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className={TH}>Student</th>
                <th scope="col" className={cn(TH, "text-right")}>Total fee</th>
                <th scope="col" className={cn(TH, "text-right")}>Paid</th>
                <th scope="col" className={cn(TH, "text-right")}>Still to pay</th>
                <th scope="col" className="w-40"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-muted">
              {rows.map((r) => (
                <tr
                  key={r.studentId}
                  className="cursor-pointer hover:bg-surface-muted/40"
                  onClick={(e) => {
                    if (!(e.target as HTMLElement).closest("button")) void navigate(`/fees/students/${r.studentId}`);
                  }}
                >
                  <th scope="row" className="px-4 py-2.5 text-left">
                    <span className="flex flex-wrap items-center gap-1.5 font-bold">
                      {r.name}
                      <StudentTags id={r.studentId} className="ml-0" />
                      {r.custom && <Badge tone="info">Own fees</Badge>}
                      {r.left && <Badge tone="danger">Left</Badge>}
                    </span>
                    <span className="block text-xs font-normal text-foreground-muted">{`${r.classLabel} · ${r.admissionNumber}`}</span>
                  </th>
                  <td className={NUM}>{rupees(r.total)}</td>
                  <td className={cn(NUM, "text-success")}>{rupees(r.paid)}</td>
                  <td className={cn(NUM, "font-bold")}>{rupees(r.due)}</td>
                  <td className="px-3 py-1.5 text-right">
                    {mayChange && r.type !== null && (
                      <Button variant="outline" size="sm" aria-label={`Change fees of ${r.name}`} onClick={() => void navigate(`/fees/students/${r.studentId}?change=1`)}>
                        <Pencil className="size-4" aria-hidden />
                        Change fees
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
