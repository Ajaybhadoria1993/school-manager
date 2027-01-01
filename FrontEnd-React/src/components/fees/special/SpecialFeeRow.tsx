import type { ReactNode } from "react";
import { Link } from "react-router";
import { useAppSelector } from "../../../redux/hooks";
import type { SpecialFeesStudent } from "../../../types";
import { formatDay } from "../../../utils/academicYear";
import { rupees } from "../../../utils/fees";
import { canOnSchool } from "../../../utils/permissions";
import { besideClass, ownThings } from "../../../utils/specialFees";
import { StudentTags } from "../../students/StudentTags";

/**
 * A student of the Special fees page: who they are, what is their own, and what they pay beside what the class pays. `before` stands in front
 * (a tick), `said` over what is theirs (what was decided), `children` at the end (what can be done). `problem`: why they were left as they were.
 */
export function SpecialFeeRow({ x, before, said, problem, children }: { x: SpecialFeesStudent; before?: ReactNode; said?: ReactNode; problem?: string; children?: ReactNode }) {
  // Somebody chosen by the school admin may have no right to the fees themselves: the name is then only a name.
  const opens = canOnSchool(useAppSelector((state) => state.auth.user), "fees.view", "fees.collect", "fees.manage");
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
      {before}
      <div className="min-w-40 flex-1">
        {opens ? (
          <Link to={`/fees/students/${x.studentId}`} className="font-semibold text-foreground hover:text-primary-deep hover:underline">
            {x.name}
          </Link>
        ) : (
          <span className="font-semibold text-foreground">{x.name}</span>
        )}
        <StudentTags id={x.studentId} />
        <span className="block text-xs text-foreground-muted">
          {x.classLabel} · {x.admissionNumber}
        </span>
      </div>
      <div className="min-w-52 flex-[1.4] space-y-0.5">
        {said}
        {ownThings(x).map((thing) => (
          <span key={thing} className="block font-semibold text-foreground">
            {thing}
          </span>
        ))}
        {x.concession && (
          <span className="block text-xs text-foreground-muted">
            {x.concession.reason}, given by {x.concession.by}
          </span>
        )}
        {x.joinedOn && x.state === "waiting" && <span className="block text-xs font-semibold text-warning">Joined on {formatDay(x.joinedOn)}: check if these fees are for a full year</span>}
      </div>
      <div className="tabular-nums sm:w-36 sm:text-right">
        <span className="block font-bold text-foreground">{rupees(x.total)}</span>
        <span className="block text-xs text-foreground-muted">{besideClass(x)}</span>
      </div>
      {children}
      {problem && (
        <p role="alert" className="w-full text-sm text-danger">
          {problem}
        </p>
      )}
    </li>
  );
}
