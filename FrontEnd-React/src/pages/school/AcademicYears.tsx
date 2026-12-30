import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight, CalendarCheck, CalendarRange, History, Pencil, Rocket } from "lucide-react";
import { useGetAcademicYearsQuery } from "../../redux/api/academicsApi";
import { useGetPromotionQuery } from "../../redux/api/studentsApi";
import { useCan } from "../../hooks/useCan";
import { formatDay, formatDayRange, nextYearAfter } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import type { AcademicYear, Promotion } from "../../types";
import { ChangeYearDialog } from "../../components/school/ChangeYearDialog";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { Button, quietButtonClass } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";

const plainLink =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-[0_4px_10px_-2px_rgb(37_99_235/0.4)] transition-all duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";
const outlineLink =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground shadow-sm transition-all duration-150 hover:border-[#cbd5e1] hover:bg-background focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";

/** Where the promotion list is, in words, for the card of the next year. */
function promotionLine(promotion: Promotion | null | undefined, startsOn: string): { text: string; done: boolean } {
  if (!promotion) return { text: "Not started", done: false };
  if (promotion.status === "draft") return { text: `In progress: ${promotion.summary.total} students`, done: false };
  if (promotion.status === "submitted") return { text: "Waiting for the school admin to approve it", done: false };
  if (promotion.status === "approved") return { text: `Approved. Students move up on ${formatDay(startsOn)}`, done: true };
  return { text: promotion.status, done: false };
}

/**
 * Manage school > Academic years (`/school/academic-years`): the running year, the next one and the years that are over. Nobody makes
 * or switches on a year (2026-12-04): the server starts the next one by itself when the running one is over, with an approved
 * promotion. Nothing is deleted: every record of a closed year stays with that year. Reads the school's years, and the open promotion
 * list of the next year when there is one. A year's name and its last day can be changed (`years.manage`): the next year follows.
 */
export default function AcademicYearsPage() {
  // The promotion list is a permission of its own: without it the list is neither asked for nor linked.
  const can = useCan();
  const mayPromote = can("promotion.manage");
  const [changing, setChanging] = useState<AcademicYear | null>(null);
  const yearsRes = useGetAcademicYearsQuery();

  const years = yearsRes.data?.data ?? [];
  const running = years.find((y) => y.status === "active");
  const waiting = years.find((y) => y.status === "pending");
  const next = running ? (waiting ?? nextYearAfter(running)) : null;
  const over = years.filter((y) => y.status === "closed");
  const promotionRes = useGetPromotionQuery(waiting?.id ?? "", { skip: !waiting || !mayPromote });
  const line = next ? promotionLine(waiting ? promotionRes.data?.data : null, next.startDate) : null;
  const changeButton = (year: AcademicYear, words = "Change") =>
    can("years.manage") && (
      <button type="button" className={quietButtonClass} aria-label={`${words} ${year.name}`} onClick={() => setChanging(year)}>
        <Pencil className="size-3.5" aria-hidden />
        {words}
      </button>
    );

  return (
    <div className="space-y-6">
      <StudentFormHeader title="Academic years" subtitle="The running year, the next one and past years." crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />

      {yearsRes.isLoading ? (
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-56 rounded-2xl" />
        </div>
      ) : yearsRes.error && !yearsRes.data ? (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-danger">{getApiError(yearsRes.error)?.message ?? "Could not load the academic years."}</p>
          <Button variant="outline" onClick={() => yearsRes.refetch()}>
            Try again
          </Button>
        </Card>
      ) : !running || !next ? (
        <StudentsNotice
          icon={CalendarRange}
          tone="warning"
          title="Your school has no running academic year yet"
          actions={
            <Link to="/dashboard" className={outlineLink}>
              Go to the dashboard
            </Link>
          }
        >
          <p>Set up the running year on the dashboard first. After that, each new year starts automatically.</p>
        </StudentsNotice>
      ) : (
        <>
          <section aria-label="Running year">
            <Card className="flex flex-wrap items-center gap-4 p-5">
              <span aria-hidden className="flex size-12 items-center justify-center rounded-2xl bg-success-soft text-success">
                <CalendarCheck className="size-6" />
              </span>
              <div className="min-w-0 flex-1 basis-40">
                <p className="text-xs font-bold uppercase tracking-wider text-foreground-muted">Running year</p>
                <p className="text-xl font-bold text-foreground">{running.name}</p>
                <p className="text-sm text-foreground-muted">{formatDayRange(running.startDate, running.endDate)}</p>
              </div>
              <span className="rounded-full bg-success-soft px-3 py-1 text-xs font-bold text-success">Running</span>
              {changeButton(running)}
            </Card>
          </section>

          <section aria-label="Next year">
            <Card className="space-y-5 p-5">
              <div className="flex flex-wrap items-center gap-3">
                <span aria-hidden className="flex size-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
                  <Rocket className="size-5" />
                </span>
                <div className="min-w-0 flex-1 basis-40">
                  <p className="text-xs font-bold uppercase tracking-wider text-foreground-muted">Next year</p>
                  <p className="text-lg font-bold text-foreground">{next.name}</p>
                  <p className="text-sm text-foreground-muted">{formatDayRange(next.startDate, next.endDate)}</p>
                </div>
                <span className="rounded-full bg-warning-soft px-3 py-1 text-xs font-bold text-warning">Starts automatically on {formatDay(next.startDate)}</span>
                {waiting && changeButton(waiting)}
              </div>

              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-background/70 px-4 py-3">
                <div className="min-w-0 flex-1 basis-40">
                  <p className="text-sm font-bold text-foreground">Promotion</p>
                  <p className="text-xs text-foreground-muted">{!mayPromote ? null : promotionRes.isLoading ? "Reading the promotion list…" : line?.text}</p>
                </div>
                {mayPromote && (
                  <Link to="/school/promotion" className={line?.done ? outlineLink : plainLink}>
                    {waiting && promotionRes.data?.data ? "Open the promotion list" : "Promote the students"}
                    <ArrowRight className="size-4" aria-hidden />
                  </Link>
                )}
              </div>
            </Card>
          </section>

          {over.length > 0 && (
            <section aria-label="Past years">
              <Card className="p-5">
                <h2 className="text-section-heading mb-3 flex items-center gap-2">
                  <History className="size-4 text-foreground-muted" aria-hidden />
                  Past years
                </h2>
                <ul className="divide-y divide-border">
                  {over.map((y) => (
                    <li key={y.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                      <span className="font-semibold text-foreground">{y.name}</span>
                      <span className="flex flex-wrap items-center gap-3 text-foreground-muted">
                        {formatDayRange(y.startDate, y.endDate)}
                        {changeButton(y, "Rename")}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          )}
          {changing && <ChangeYearDialog year={changing} next={next.name} onClose={() => setChanging(null)} />}
        </>
      )}
    </div>
  );
}
