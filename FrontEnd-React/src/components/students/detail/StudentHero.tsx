import type { ReactNode } from "react";
import { CalendarDays, Hash, House, UserCheck, UserX, UsersRound, type LucideIcon } from "lucide-react";
import { TONES, type Tone } from "../../../constants/tones";
import type { StudentDetail } from "../../../types";
import { formatDay } from "../../../utils/academicYear";
import { cn } from "../../../utils/helpers";
import { ageText, avatarTone, formatMoment, placeLabel } from "../../../utils/students";
import { PhotoField } from "../../documents/PhotoField";
import { Card } from "../../ui/Card";
import { StudentTags } from "../StudentTags";

function Tile({ icon: Icon, tone, label, children }: { icon: LucideIcon; tone: Tone; label: string; children: ReactNode }) {
  return (
    <Card className="flex items-center gap-3 p-4">
      <span aria-hidden className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", TONES[tone].tile)}>
        <Icon className="size-5" />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-foreground-muted">{label}</p>
        <p className="truncate text-base font-bold text-foreground">{children}</p>
      </div>
    </Card>
  );
}

/** What the three parts of the top of a student's page need: the student, and whether the photo may be changed (for the first). */
const current = (student: StudentDetail) => student.enrolments.find((e) => e.current);

/** The round photo (a drawn boy or girl when there is none) with the name, the class and the main facts. */
export function StudentHeroCard({ student, canPhoto, children }: { student: StudentDetail; canPhoto: boolean; /** At the right of the last fact, inside the same card (the documents). */ children?: ReactNode }) {
  const inactive = student.status === "inactive";
  const year = current(student)?.academicYear?.name ?? null;
  const t = TONES[avatarTone(student.admissionNumber)];
  const facts = [
    `Admission No : ${student.admissionNumber}`,
    student.dateOfBirth ? `Date of Birth : ${formatDay(student.dateOfBirth)} (Age: ${ageText(student.dateOfBirth)})` : null,
    student.gender ? `Gender : ${student.gender}` : null,
    year ? `Academic Year : ${year}` : null,
  ].filter((f): f is string => f !== null);

  return (
    <Card role="region" aria-label="Student summary" className="flex flex-wrap items-center gap-5 p-5">
      <PhotoField studentId={student.id} name={student.name} canChange={canPhoto} gender={student.gender} variant="hero" />
      <div className="min-w-0 flex-1 basis-56 space-y-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-section-heading">{student.name}</h2><StudentTags id={student.id} />
          {!inactive && student.place && <span className={cn("rounded-lg px-2.5 py-0.5 text-xs font-bold ring-1 ring-inset", t.chip)}>{placeLabel(student.place)}</span>}
        </div>
        {/* The facts, and at the right of the last of them (Academic Year) the buttons: their middle is the line's middle. */}
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <ul className="space-y-1">
            {facts.map((f) => (
              <li key={f} className="text-sm text-foreground-secondary">
                {f}
              </li>
            ))}
          </ul>
          {children && <div className="-mb-2.5 max-sm:w-full">{children}</div>}
        </div>
      </div>
    </Card>
  );
}

/** At the right of the photo: active (and since when in this class), or inactive (and since when). */
export function StudentStatusCard({ student }: { student: StudentDetail }) {
  const inactive = student.status === "inactive";
  const now = current(student);
  return (
    <Card role="region" aria-label="Student status" className={cn("flex flex-col justify-center gap-3 p-5", inactive ? "bg-warning-soft/60" : "bg-success-soft/50")}>
      <div className="flex items-center gap-2.5">
        <span aria-hidden className={cn("flex size-10 items-center justify-center rounded-full text-white", inactive ? "bg-warning" : "bg-success")}>
          {inactive ? <UserX className="size-5" /> : <UserCheck className="size-5" />}
        </span>
        <p className={cn("text-base font-bold", inactive ? "text-warning" : "text-success")}>{inactive ? "Inactive Student" : "Active Student"}</p>
      </div>
      {inactive ? (
        student.inactive && (
          <div>
            <p className="text-xs font-semibold text-foreground-muted">Inactive Since</p>
            <p className="text-sm font-bold text-foreground">{formatMoment(student.inactive.at)}</p>
          </div>
        )
      ) : now ? (
        <div>
          <p className="text-xs font-semibold text-foreground-muted">In This Class Since</p>
          <p className="text-sm font-bold text-foreground">{formatDay(now.enrolledAt.slice(0, 10))}</p>
        </div>
      ) : (
        <p className="text-sm text-foreground-muted">No class in the current academic year.</p>
      )}
    </Card>
  );
}

/** Four small tiles: the house, the roll number, the admission date and the brothers and sisters. Two across on a narrow place, four on a wide one. */
export function StudentTiles({ student }: { student: StudentDetail }) {
  return (
    <div role="group" aria-label="Student at a glance" className="grid grid-cols-2 gap-4 @3xl:grid-cols-4">
      <Tile icon={House} tone="warning" label="House">
        {student.house ?? "Not given"}
      </Tile>
      <Tile icon={Hash} tone="primary" label="Roll No.">
        {student.place?.rollNumber ?? "Not given"}
      </Tile>
      <Tile icon={CalendarDays} tone="success" label="Admission date">
        {formatDay(student.admissionDate)}
      </Tile>
      <Tile icon={UsersRound} tone="danger" label="Brothers and sisters">
        {student.siblings.length}
      </Tile>
    </div>
  );
}
