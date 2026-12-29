import { diaryTime } from "../../utils/diaryEdits";
import { freshTill } from "../../utils/changeRequests";

/** "Change till 10:45 am": the soonest end of the 15 minutes of what is given here (docs/requests.md). Nothing when none is running. */
export function ChangeTill({ of }: { of: readonly ({ changeableUntil?: string } | null | undefined)[] }) {
  const till = freshTill(of);
  return till ? <span className="text-[11px] font-semibold text-warning">{`Change till ${diaryTime(till)}`}</span> : null;
}
