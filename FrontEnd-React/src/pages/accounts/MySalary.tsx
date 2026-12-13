import { BadgeIndianRupee } from "lucide-react";
import { PaperActions } from "../../components/accounts/PaperActions";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";
import { useGetMySlipsQuery } from "../../redux/api/payrollApi";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { monthTitle } from "../../utils/calendar";
import { modeName } from "../../constants/accounts";
import { rupees } from "../../utils/fees";

/** A teacher's or staff member's own salary: what the school has given (no slip), and the paid salary slips, each to download as a PDF. */
export default function MySalary() {
  const res = useGetMySlipsQuery();
  const items = res.data?.data.items ?? [];
  const given = res.data?.data.given ?? [];
  return (
    <div className="space-y-5">
      <StudentFormHeader title="My salary" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      {res.isLoading ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : res.isError ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load your salary."}</p>
          <Button variant="outline" onClick={() => res.refetch()}>
            Try again
          </Button>
        </Card>
      ) : items.length === 0 && given.length === 0 ? (
        <StudentsNotice icon={BadgeIndianRupee} tone="primary" title="No salary yet">
          <p>It appears here once the school has paid your salary for a month.</p>
        </StudentsNotice>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {given.map((g) => (
            <div key={g.id} data-salary={g.id}>
              <Card className="space-y-3 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-section-heading">{monthTitle(g.month)}</h2>
                    <p className="text-xs text-foreground-muted">{g.number}</p>
                  </div>
                  <Badge tone="success">Paid {formatDay(g.on)}</Badge>
                </div>
                <p className="text-lg font-semibold">{rupees(g.amount)}</p>
                <p className="text-sm text-foreground-secondary">{modeName(g.mode) + (g.reference ? ` · ${g.reference}` : "")}</p>
              </Card>
            </div>
          ))}
          {items.map((s) => (
            <Card key={s.id} className="space-y-3 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-section-heading">{monthTitle(s.month)}</h2>
                  <p className="text-xs text-foreground-muted">{s.number}</p>
                </div>
                <Badge tone="success">Paid {s.paid ? formatDay(s.paid.on) : ""}</Badge>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-sm">
                <div>
                  <dt className="text-xs text-foreground-muted">Gross</dt>
                  <dd className="font-semibold">{rupees(s.gross)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-foreground-muted">Cut</dt>
                  <dd className="font-semibold">{rupees(s.lossOfPay + s.deducted)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-foreground-muted">Net pay</dt>
                  <dd className="font-semibold">{rupees(s.net)}</dd>
                </div>
              </dl>
              <div className="flex flex-wrap gap-2">
                <PaperActions kind="salary-slip" id={s.id} fileName={`Salary-slip-${s.month}.pdf`} />
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
