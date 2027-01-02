import { useState } from "react";
import { BadgeCheck, BadgePercent } from "lucide-react";
import { AskFirst, type Ask } from "../../components/fees/special/AskFirst";
import { DecidedFees } from "../../components/fees/special/DecidedFees";
import { RunningFees } from "../../components/fees/special/RunningFees";
import { useDecide } from "../../components/fees/special/useDecide";
import { WaitingFees } from "../../components/fees/special/WaitingFees";
import { WhoConfirms } from "../../components/fees/special/WhoConfirms";
import { PrintButtons } from "../../components/print/PrintButtons";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { PageBackNav } from "../../components/ui/PageBackNav";
import { Skeleton } from "../../components/ui/Skeleton";
import { useGetSpecialFeesQuery } from "../../redux/api/feesApi";
import { useAppSelector } from "../../redux/hooks";
import { getApiError } from "../../utils/apiErrors";
import { specialFeesSheet } from "../../utils/sheets/fees";
import { todayInIndia } from "../../utils/students";

/**
 * Fees > Special fees (`/fees/confirm`, 2026-12-30): the students whose own fees, concession or payment days came into this session by themselves.
 * The school admin, and whoever the admin chose, says for each whether they go on or the class's fees apply; until then they go on. Below it what was
 * decided, with the way back, and who was given special fees in this session (they are asked about when the next one starts). Rules and cases: docs/fees.md.
 */
export default function SpecialFeesPage() {
  const isAdmin = useAppSelector((state) => state.auth.user?.role === "school_admin");
  const res = useGetSpecialFeesQuery();
  const { decide, left, busy } = useDecide();
  const [ask, setAsk] = useState<Ask | null>(null);
  const data = res.data?.data;
  const year = data?.year?.name ?? "";
  const running = data?.running ?? [];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <BadgePercent className="size-5" aria-hidden />
        </span>
        <div>
          <h1 className="text-page-heading">Special fees</h1>
          <p className="text-sm text-foreground-muted">Students with their own fees, a concession or their own payment days</p>
          <PageBackNav className="mt-2" crumbs={[{ label: "Dashboard", to: "/dashboard" }, { label: "Special fees" }]} />
        </div>
        {data && data.items.length + running.length + data.decided.filter((x) => x.state !== "stopped").length > 0 && (
          <div className="ml-auto flex flex-wrap gap-2">
            <PrintButtons make={() => [specialFeesSheet(data, todayInIndia())]} disabled={res.isFetching} />
          </div>
        )}
      </header>

      {isAdmin && <WhoConfirms />}

      {!data ? (
        res.error ? (
          <Card className="flex flex-col items-center gap-3 py-12 text-center">
            <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the special fees."}</p>
            <Button variant="outline" onClick={() => void res.refetch()}>
              Try again
            </Button>
          </Card>
        ) : (
          <Skeleton className="h-64 rounded-2xl" />
        )
      ) : (
        <>
          {data.items.length > 0 ? (
            <>
              <p className="text-sm text-foreground-muted">These fees apply in {year} until you decide. Bus fees carry over too, and don't need an OK.</p>
              <WaitingFees items={data.items} busy={busy} left={left} decide={decide} ask={setAsk} />
            </>
          ) : data.decided.length + running.length > 0 ? null : (
            <Card className="flex flex-col items-center gap-2 px-4 py-10 text-center">
              <span className="flex size-11 items-center justify-center rounded-full bg-success-soft text-success">
                <BadgeCheck className="size-5" aria-hidden />
              </span>
              <p className="font-semibold text-foreground">No student has special fees</p>
              <p className="max-w-md text-sm text-foreground-muted">Students you give own fees, a concession or own payment days are listed here.</p>
            </Card>
          )}
          <RunningFees items={running} year={year} />
          <DecidedFees items={data.decided} year={year} busy={busy} left={left} ask={setAsk} />
        </>
      )}
      {ask && <AskFirst ask={ask} decide={decide} onClose={() => setAsk(null)} />}
    </div>
  );
}
