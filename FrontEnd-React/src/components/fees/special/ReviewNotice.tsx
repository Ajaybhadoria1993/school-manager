import { useState } from "react";
import { BadgePercent } from "lucide-react";
import { useReadOnlyYear } from "../../../hooks/useReadOnlyYear";
import { useAppSelector } from "../../../redux/hooks";
import type { FeeAccount } from "../../../types";
import { getApiError } from "../../../utils/apiErrors";
import { dayInIndia } from "../../../utils/fees";
import { mayConfirmFees } from "../../../utils/permissions";
import { Button } from "../../ui/Button";
import { Notice } from "../../ui/Notice";
import { useToast } from "../../ui/toast-context";
import { AskFirst, type Ask } from "./AskFirst";
import { useDecide } from "./useDecide";

/**
 * On a student's fees: their special fees came from last session, and wait for an answer (given here by whoever may), or what was answered, by
 * whom, with the way back from the class fees. Nothing for a student without special fees.
 */
export function ReviewNotice({ account }: { account: FeeAccount }) {
  const { push } = useToast();
  const readOnly = useReadOnlyYear();
  const mayDecide = mayConfirmFees(useAppSelector((state) => state.auth.user)) && !readOnly && account.year.status === "active";
  const { decide, left, busy } = useDecide();
  const [ask, setAsk] = useState<Ask | null>(null);
  const { review, student, year } = account;
  if (!review) return null;
  const { from, state } = review;
  const why = left[student.id];
  const answered = [review.by && `by ${review.by}`, review.at && `on ${dayInIndia(review.at)}`].filter(Boolean).join(" ");
  const about = (what: Ask["what"], was: Ask["was"]) => setAsk({ what, was, students: [{ studentId: student.id, name: student.name, from }] });
  const keep = () => decide([student.id], true).catch((err) => push("error", getApiError(err)?.message ?? "Could not save. Please try again."));

  return (
    <>
      {state === "waiting" ? (
        <Notice
          icon={BadgePercent}
          action={
            mayDecide && (
              <span className="flex flex-wrap gap-2">
                <Button size="sm" disabled={busy} onClick={() => void keep()}>
                  Keep
                </Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => about("stop", "waiting")}>
                  Use class fees
                </Button>
              </span>
            )
          }
        >
          <p className="font-semibold">Special fees carried over from {from}.</p>
          <p>{mayDecide ? `Should ${student.name} keep them in ${year.name}?` : "They stay as they are until the school decides."}</p>
        </Notice>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-foreground-muted">
          <p>
            {state === "kept" && `Special fees carried over from ${from}, kept ${answered}.`}
            {state === "changed" && `Special fees carried over from ${from}, changed ${answered}.`}
            {state === "stopped" && `Special fees from ${from} ended ${answered}. The class fees apply now.`}
          </p>
          {state === "stopped" && mayDecide && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => about("back", "stopped")}>
              Bring back
            </Button>
          )}
        </div>
      )}
      {why && (
        <p role="alert" className="text-sm text-danger">
          {why}
        </p>
      )}
      {ask && <AskFirst ask={ask} decide={decide} onClose={() => setAsk(null)} />}
    </>
  );
}
