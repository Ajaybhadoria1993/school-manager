import { CheckCheck, CircleAlert, Hourglass, Undo2 } from "lucide-react";
import { useFeatureOff } from "../../../features/featureFlags";
import type { Promotion, PromotionChange } from "../../../types";
import { formatDay } from "../../../utils/academicYear";
import { plural } from "../../../utils/academics";
import { seatsToGrow, type toLookAt } from "../../../utils/promotion";
import { istDay, namesPreview } from "../../../utils/students";
import { quietButtonClass } from "../../ui/Button";
import { Notice } from "../../ui/Notice";

/**
 * What the open list has to say: where it stands (sent back, waiting, approved), then what somebody should look at (`look`), each with
 * what can be done about it. `onLook` shows only those students; `onChange` changes them on the page, on a draft.
 */
export function ListNotices({ promotion, look, startsOn, mayApprove, onLook, onChange }: { promotion: Promotion; look: ReturnType<typeof toLookAt>; startsOn: string; mayApprove: boolean; onLook: () => void; onChange: (list: PromotionChange[]) => void }) {
  const feesOff = useFeatureOff("fees");
  const { status, decision, toYear, dues, joined = [] } = promotion;
  const draft = status === "draft";
  const approved = status === "approved";
  /** How a list that cannot be changed now is changed all the same. */
  const how = draft ? "" : approved ? (mayApprove ? " Edit the list to fix this." : "") : mayApprove ? " Send the list back to fix this." : " Take the list back to fix this.";
  const growing = approved ? seatsToGrow(promotion) : [];
  const { needing, blocked, undecided, closed, above } = look;
  const closedClasses = [...new Set(closed.map((e) => e.closedClass))];
  const showThem = (
    <button type="button" className={quietButtonClass} onClick={onLook}>
      Show them
    </button>
  );

  return (
    <>
      {draft && decision?.outcome === "rejected" && (
        <Notice icon={Undo2}>
          Sent back by {decision.by.name}
          {decision.note ? `: ${decision.note}` : ". Make the changes and send it again."}
        </Notice>
      )}
      {status === "submitted" && <Notice icon={Hourglass}>{mayApprove ? "Waiting for your approval." : "Waiting for the school admin to approve it. To change anything, take the list back first."}</Notice>}
      {approved && decision && (
        <Notice tone="success" icon={CheckCheck}>
          Approved by {decision.by.name} on {formatDay(istDay(decision.at))}. Students move to their new classes on {formatDay(startsOn)}, when {toYear.name} starts automatically. Anyone leaving becomes inactive that
          day. Every class keeps its class teacher{feesOff ? "" : " and its fees"}, and you can change {feesOff ? "that" : "both"} later.
        </Notice>
      )}
      {approved && dues && (
        <p className="text-sm text-foreground-muted">
          {plural(dues.students, "student")} {dues.students === 1 ? "has" : "have"} been allowed to leave with fees due: {dues.reason} ({dues.by})
        </p>
      )}
      {growing.length > 0 && (
        <p className="text-sm text-foreground-muted">
          Seats go up on {formatDay(startsOn)}: {growing.map((g) => `${g.name} from ${g.from} to ${g.to}`).join(", ")}.
        </p>
      )}
      {joined.length > 0 && (
        <Notice icon={CircleAlert}>
          {plural(joined.length, "student")} joined after the list was approved: {namesPreview(joined.map((j) => `${j.name} (${j.className})`))}. They'll stay in their class
          {mayApprove ? " unless you edit the list and promote again." : "."}
        </Notice>
      )}
      {needing.length > 0 && !approved && (
        <Notice icon={CircleAlert} action={showThem}>
          {needing.length === 1 ? "1 student needs" : `${needing.length} students need`} a class for {toYear.name}.{" "}
          {blocked.length > 0
            ? `${blocked.join(" ")} Or ${draft ? "" : mayApprove ? "send the list back and " : "take the list back and "}mark these students Pending for now.`
            : draft
              ? "Choose one beside their name, or use Send all to for the whole class."
              : how.trim()}
        </Notice>
      )}
      {closed.length > 0 && (
        <Notice icon={CircleAlert} action={showThem}>
          {closedClasses.join(" and ")} {closedClasses.length === 1 ? "was" : "were"} closed after the list was made. Please check the {closed.length === 1 ? "student who was" : `${closed.length} students who were`} going there.
          {how}
        </Notice>
      )}
      {above.map((g) => (
        <Notice
          key={g.classId}
          role="status"
          icon={CircleAlert}
          action={
            draft && (
              <button type="button" className={quietButtonClass} onClick={() => onChange(g.entries.map((e) => ({ studentId: e.studentId, outcome: "promote", ...(g.nextId ? { classId: g.nextId } : {}) })))}>
                {g.nextName ? `Send them to ${g.nextName}` : "Send them up"}
              </button>
            )
          }
        >
          Your school now has {g.nextName ?? `a class above ${g.className}`}, but {plural(g.entries.length, "student")} in {g.className} {g.entries.length === 1 ? "is" : "are"} still marked Leave, because {g.className} was the
          last class when the list was made.{how}
        </Notice>
      ))}
      {undecided.length > 0 && !approved && (
        <Notice icon={CircleAlert} action={showThem}>
          {plural(undecided.length, "student")} joined after the list was made: {namesPreview(undecided.map((e) => e.name))}. {draft ? "Choose Promote or Stay for each one." : "Nobody has decided about them yet."}
        </Notice>
      )}
    </>
  );
}
