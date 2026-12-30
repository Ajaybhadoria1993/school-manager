import { useState } from "react";
import { ClipboardList, Rocket } from "lucide-react";
import { academicsApi, useGetAcademicYearsQuery } from "../../redux/api/academicsApi";
import { useGetPromotionQuery, useStartPromotionMutation } from "../../redux/api/studentsApi";
import { useAppDispatch, useAppSelector } from "../../redux/hooks";
import { formatDay, nextYearAfter } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { mayApprovePromotion } from "../../utils/permissions";
import { EarlierLists } from "../../components/students/promotion/EarlierLists";
import { PendingResults } from "../../components/students/promotion/PendingResults";
import { PromotionList } from "../../components/students/promotion/PromotionList";
import { PromotionSteps } from "../../components/students/promotion/PromotionSteps";
import { ThisYear } from "../../components/students/promotion/ThisYear";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";

/**
 * Manage school > Promotion (`/school/promotion`): who goes to which class when the running year ends. From top to bottom:
 * - `PendingResults`: once a new year has started, whoever is not promoted yet, sent up one by one, by class or all at once;
 * - `ThisYear`: what the running year began with (who went up, who stays, roll numbers), and how a mistake is taken back;
 * - `PromotionList`: the list for the next year. The server makes that year with it, with a suggestion for every student (the next class,
 *   the same section; leave from the last class); it is changed, saved, and promoted (or sent to the school admin for approval). The
 *   students move when the next year starts by itself. While there is a list it stands above `ThisYear`: it is what is worked on;
 * - `EarlierLists`: the lists of the years before.
 * Rules and cases: docs/students.md > Promotion.
 */
export default function PromotionPage() {
  const mayApprove = mayApprovePromotion(useAppSelector((state) => state.auth.user));
  const yearsRes = useGetAcademicYearsQuery();
  const years = yearsRes.data?.data ?? [];
  const next = years.find((y) => y.status === "pending");
  const running = years.find((y) => y.status === "active");
  const dispatch = useAppDispatch();
  // The next year as it is, or as it will be made.
  const coming = next ?? (running ? { ...nextYearAfter(running), id: "" } : null);
  const promotionRes = useGetPromotionQuery(next?.id ?? "", { skip: !next });
  const [start, { isLoading: starting }] = useStartPromotionMutation();
  const [problem, setProblem] = useState<string | null>(null);
  const promotion = promotionRes.data?.data ?? null;

  const title = promotion ? `Promote ${promotion.fromYear.name} to ${promotion.toYear.name}` : "Promotion";

  async function makeList() {
    setProblem(null);
    try {
      await start().unwrap();
      // The next year was made with the list: read the years again.
      if (!next) dispatch(academicsApi.util.invalidateTags(["AcademicYear"]));
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not make the list. Please try again.");
    }
  }

  return (
    <div className="space-y-6">
      <StudentFormHeader title={title} subtitle="Decide who goes to which class when the year ends." crumbs={[{ label: "Academic years", to: "/school/academic-years" }]} />

      <PendingResults mayEnter={mayApprove} />
      {!promotion && <ThisYear mayEnter={mayApprove} />}

      {yearsRes.isLoading || (next && promotionRes.isLoading) ? (
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      ) : (yearsRes.error && !yearsRes.data) || (promotionRes.error && !promotionRes.data) ? (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-danger">{getApiError(yearsRes.error ?? promotionRes.error)?.message ?? "Could not load the promotion."}</p>
          <Button
            variant="outline"
            onClick={() => {
              void yearsRes.refetch();
              if (next) void promotionRes.refetch();
            }}
          >
            Try again
          </Button>
        </Card>
      ) : !running || !coming ? (
        <StudentsNotice icon={Rocket} tone="primary" title="Your school has no running academic year yet">
          <p>Set up the running year on the dashboard first.</p>
        </StudentsNotice>
      ) : !promotion ? (
        <>
          <PromotionSteps status={null} startsOn={coming.startDate} mayApprove={mayApprove} />
          <StudentsNotice
            icon={ClipboardList}
            tone="primary"
            title={`Promote the students of ${running.name}`}
            actions={
              <Button loading={starting} onClick={() => void makeList()}>
                Make the promotion list
              </Button>
            }
          >
            <p>
              We'll suggest the next class, in the same section, for every student in {running.name}. Check the list and change what you need. Students move when {coming.name} starts automatically on{" "}
              {formatDay(coming.startDate)}.
            </p>
            {problem && (
              <p role="alert" className="font-semibold text-danger">
                {problem}
              </p>
            )}
          </StudentsNotice>
        </>
      ) : (
        <PromotionList key={promotion.id} promotion={promotion} startsOn={coming.startDate} mayApprove={mayApprove} />
      )}

      {promotion && <ThisYear mayEnter={mayApprove} />}
      <EarlierLists />
    </div>
  );
}
