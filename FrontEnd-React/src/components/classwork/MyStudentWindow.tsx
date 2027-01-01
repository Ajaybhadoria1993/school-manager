import type { ReactNode } from "react";
import { Phone, UserRound } from "lucide-react";
import { useGetMyClassStudentQuery } from "../../redux/api/classroomApi";
import type { StudentRow } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { ageText, formatMobile } from "../../utils/students";
import { StudentAvatar } from "../students/StudentAvatar";
import { AppModal } from "../ui/AppModal";
import { Badge } from "../ui/Badge";
import { Skeleton } from "../ui/Skeleton";
import { StudentTags } from "../students/StudentTags";

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-foreground-muted">{label}</dt>
      <dd className="break-words text-sm font-semibold text-foreground">{children || "Not given"}</dd>
    </div>
  );
}

/**
 * One student of a class of the teacher's, to read. For a class they hold a post in: the details, the health notes and the parents with their
 * phones. For a class they only teach in the server sends the names alone, and no empty line stands for what is not sent.
 */
export function MyStudentWindow({ student, classLabel, onClose }: { student: StudentRow; classLabel: string; onClose: () => void }) {
  const res = useGetMyClassStudentQuery(student.id, { refetchOnMountOrArgChange: true });
  const detail = res.currentData?.data;
  const home = detail?.address;
  const address = home ? [home.line1, home.line2, home.city, home.state, home.pincode].filter(Boolean).join(", ") : "";

  return (
    <AppModal title={student.name} icon={UserRound} size="lg" onClose={onClose}>
      <div className="flex items-center gap-3">
        <StudentAvatar name={student.name} seed={student.admissionNumber} />
        <div className="min-w-0">
          <p className="font-mono text-sm font-semibold text-foreground">{student.admissionNumber}<StudentTags id={student.id} /></p>
          <p className="text-xs text-foreground-muted">
            {student.place?.rollNumber != null ? `${classLabel} · Roll ${student.place.rollNumber}` : classLabel}
          </p>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Line label="Date of birth">{student.dateOfBirth ? `${formatDay(student.dateOfBirth)} (${ageText(student.dateOfBirth)})` : "-"}</Line>
        <Line label="Gender">{student.gender ?? "-"}</Line>
        <Line label="Admitted">{formatDay(student.admissionDate)}</Line>
        {home && detail && (
          <>
            <Line label="Blood group">{detail.bloodGroup}</Line>
            <Line label="Emergency mobile">{formatMobile(detail.emergencyMobile)}</Line>
            <Line label="Medical notes">{detail.medicalNotes}</Line>
            <div className="col-span-2 sm:col-span-3">
              <Line label="Address">{address}</Line>
            </div>
          </>
        )}
      </dl>
      {res.error && !detail ? (
        <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the details."}</p>
      ) : !detail ? (
        <Skeleton className="h-24 rounded-xl" />
      ) : (
        <ul aria-label="Parents" className="grid gap-3 sm:grid-cols-2">
          {detail.guardians.map((g) => (
            <li key={`${g.relation}-${g.name}`} className="space-y-1 rounded-xl border border-border bg-surface-muted/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-bold text-foreground">{g.name}</p>
                {g.isPrimary && <Badge tone="primary">Primary</Badge>}
              </div>
              <p className="text-xs text-foreground-muted">{[g.relation, g.occupation].filter(Boolean).join(" · ")}</p>
              {[g.mobile, g.alternateMobile].filter(Boolean).map((mobile) => (
                <a key={mobile} href={`tel:+91${mobile}`} className="flex items-center gap-1.5 text-sm font-semibold text-primary-deep hover:underline">
                  <Phone className="size-3.5" aria-hidden />
                  {formatMobile(mobile)}
                </a>
              ))}
            </li>
          ))}
        </ul>
      )}
    </AppModal>
  );
}
