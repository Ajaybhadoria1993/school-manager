import { createContext, useContext, type ReactNode } from "react";
import { Link } from "react-router";
import {
  AtSign,
  BriefcaseBusiness,
  CalendarClock,
  ClipboardList,
  Fingerprint,
  FolderTree,
  HeartHandshake,
  HeartPulse,
  History,
  MapPin,
  Pencil,
  Phone,
  School,
  Smartphone,
  Sparkles,
  Star,
  UserRound,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { PRIMARY_MEANS } from "../../../constants/students";
import type { CustomFieldDef } from "../../../constants/studentFields";
import { TONES, type Tone } from "../../../constants/tones";
import { formatDay } from "../../../utils/academicYear";
import { cn } from "../../../utils/helpers";
import { MovesList } from "./MovesList";
import { ConcessionValue } from "./FeeConcession";
import { customFieldIsFor } from "../../../utils/fieldRules";
import { ageText, formatAadhaar, formatMobile, placeLabel } from "../../../utils/students";
import type { StudentDetail } from "../../../types";
import { SECTION_TITLES, type StudentSection } from "../../../utils/studentSections";
import { Card } from "../../ui/Card";
import { InfoTip } from "../../ui/Hint";
import { StudentAvatar } from "../StudentAvatar";
import { ParentPhotoField } from "../../documents/ParentPhotoField";
import { useGetParentPhotosQuery } from "../../../redux/api/documentsApi";
import { StudentTags } from "../StudentTags";

/** Opens a part's Edit window; nothing when the student cannot be changed here. */
type EditPart = (section: StudentSection, focus?: string) => void;
const EditContext = createContext<EditPart | undefined>(undefined);

function Block({ icon: Icon, tone, title, tip, index, className, section, children }: { icon: LucideIcon; tone: Tone; title: string; tip?: ReactNode; index: number; className?: string; /** The part's Edit (top right). */ section?: StudentSection; children: ReactNode }) {
  const t = TONES[tone];
  const edit = useContext(EditContext);
  return (
    <Card className={cn("stagger-item relative overflow-clip p-5", className)} style={{ "--i": index } as React.CSSProperties}>
      <div aria-hidden className={cn("pointer-events-none absolute -right-12 -top-12 size-40 rounded-full bg-gradient-to-br to-transparent blur-2xl", t.glow)} />
      <div className="relative flex items-center gap-2">
        <h2 className="text-section-heading flex min-w-0 flex-1 items-center gap-2.5">
          <span aria-hidden className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", t.gradient)}>
            <Icon className="size-4.5" />
          </span>
          {title}
          {tip && <InfoTip label={`About ${title.toLowerCase()}`}>{tip}</InfoTip>}
        </h2>
        {section && edit && (
          <button
            type="button"
            onClick={() => edit(section)}
            aria-label={`Edit ${title.toLowerCase()}`}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-foreground shadow-sm transition-colors hover:border-primary/40 hover:text-primary-deep"
          >
            <Pencil className="size-3.5" aria-hidden />
            Edit
          </button>
        )}
      </div>
      <div className="relative mt-4">{children}</div>
    </Card>
  );
}

/** A label and its value, one row of a block. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-border/70 py-2 last:border-0">
      <dt className="text-xs font-semibold uppercase tracking-wide text-foreground-muted">{label}</dt>
      <dd className="min-w-0 text-right text-sm font-semibold text-foreground">{children}</dd>
    </div>
  );
}

/** The rows of a full-width card in two columns as tall as each other (on a narrow screen one under the other). */
function TwoColumns({ rows }: { rows: { label: string; value: ReactNode }[] }) {
  const half = Math.ceil(rows.length / 2);
  return (
    <div className="grid gap-x-12 @2xl:grid-cols-2">
      {[rows.slice(0, half), rows.slice(half)].map((part, i) => (
        <dl key={i} className={cn(i === 0 && rows.length > 1 && "border-b border-border/70 @2xl:border-0")}>
          {part.map((r) => (
            <Row key={r.label} label={r.label}>
              {r.value}
            </Row>
          ))}
        </dl>
      ))}
    </div>
  );
}

const yes = (on: boolean) => (on ? "Yes" : "No");

/** A detail with no answer (it is filled in with the Edit of its part). */
const none = <span className="font-normal text-foreground-muted">Not given</span>;

/** An answer to a field of the school's own, as the page shows it: a day as "1 Apr 2026", a tick as Yes / No. */
function ownAnswer(field: CustomFieldDef, answer: string | number | boolean | undefined) {
  if (answer === undefined || answer === "") return field.type === "yesNo" ? "No" : none;
  if (field.type === "yesNo") return answer === true ? "Yes" : "No";
  if (field.type === "date" && typeof answer === "string") return formatDay(answer);
  return String(answer);
}

/**
 * A student's page when it is only read: who they are, this year's place, their parents, brothers and sisters, history, address, and
 * the school's own fields (`custom`: the ones asked, and any other this student has an answer for). `onEdit` (whoever may change the
 * student) puts an Edit at the top right of each part that can be changed (2026-12-27, owner: only Edit, no Add beside "Not given").
 */
export function StudentOverview({
  student,
  custom = [],
  canPhoto = false,
  onEdit,
}: {
  student: StudentDetail;
  custom?: CustomFieldDef[];
  /** The parents' photos may be changed. */
  canPhoto?: boolean;
  onEdit?: EditPart;
}) {
  // The parents' photos: one request for all of them (none while the student has no parent); a parent with none is drawn by relation.
  const parentPhotos = useGetParentPhotosQuery(student.id, { skip: student.guardians.length === 0 });
  // A field for some classes only (Subject group: Class 11 and 12) is listed for a student of those, and for any student who has an answer to it.
  const own = custom.filter((f) => (f.mode !== "hidden" && customFieldIsFor(f, student.place?.className)) || student.custom?.[f.key] !== undefined);
  const place = student.place;
  const a = student.address;
  const addressLines = [a.line1, a.line2, [a.city, [a.state, a.pincode].filter(Boolean).join(" ")].filter(Boolean).join(", ")].filter(Boolean) as string[];
  const current = student.enrolments.find((e) => e.current);

  return (
    <EditContext.Provider value={onEdit}>
    <div className="grid gap-5 @2xl:grid-cols-2">
      <Block icon={UserRound} tone="primary" title="Personal Information" index={0} section="personal">
        <dl>
          <Row label="Admission number">
            <span className="font-mono">{student.admissionNumber}</span>
          </Row>
          <Row label="Gender">{student.gender ?? none}</Row>
          <Row label="Date of birth">
            {student.dateOfBirth ? (
              <>
                {formatDay(student.dateOfBirth)} <span className="font-normal text-foreground-muted">({ageText(student.dateOfBirth)})</span>
              </>
            ) : (
              none
            )}
          </Row>
          <Row label="Admitted on">{student.admissionDate ? formatDay(student.admissionDate) : none}</Row>
          <Row label="Blood group">{student.bloodGroup ?? none}</Row>
          <Row label="Category">{student.category ?? none}</Row>
        </dl>
      </Block>

      <Block icon={FolderTree} tone="success" title="Academic Details" index={1} section={place ? "academic" : undefined}>
        {place ? (
          <dl>
            <Row label="Class">{place.className}</Row>
            <Row label="Academic year">{current?.academicYear?.name ?? "This year"}</Row>
            {place.sectionCount > 1 && place.sectionName && <Row label="Section">{place.sectionName}</Row>}
            <Row label="Roll number">{place.rollNumber != null ? place.rollNumber : none}</Row>
            <Row label="House">{student.house ?? none}</Row>
            {current && <Row label="In this class since">{formatDay(current.enrolledAt.slice(0, 10))}</Row>}
          </dl>
        ) : (
          <p className="text-sm text-foreground-muted">No class in the current academic year.</p>
        )}
      </Block>

      <Block
        icon={UsersRound}
        tone="warning"
        title="Parents and guardians"
        index={2}
        section="parents"
        className="@2xl:col-span-2"
        tip="One parent is one record for all their children."
      >
        <ul className="grid gap-3 @2xl:grid-cols-2">
          {student.guardians.map((g) => (
            <li
              key={g.id}
              aria-label={g.name}
              className={cn("rounded-2xl border p-4", g.isPrimary ? "border-2 border-primary! bg-primary-soft/40 shadow-card ring-4 ring-primary/10" : "border-border bg-background/60")}
            >
              <div className="flex items-center gap-3">
                <ParentPhotoField studentId={student.id} guardianId={g.id} name={g.name} relation={g.relation} photo={parentPhotos.data?.data.photos[g.id] ?? null} canChange={canPhoto} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-foreground">{g.name}</p>
                  <p className="text-xs text-foreground-muted">{g.relation}</p>
                </div>
                {g.isPrimary && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-bold text-white">
                    <Star className="size-3" aria-hidden />
                    Primary
                  </span>
                )}
              </div>
              <dl className="mt-3 space-y-1.5 text-sm">
                <div className="flex items-center gap-2">
                  <Phone className="size-3.5 text-foreground-muted" aria-hidden />
                  <dt className="sr-only">Mobile</dt>
                  <dd>
                    {g.mobile ? (
                      <a href={`tel:+91${g.mobile}`} className="font-semibold text-primary-deep underline-offset-2 hover:underline">
                        +91 {formatMobile(g.mobile)}
                      </a>
                    ) : (
                      none
                    )}
                    {g.mobile && !g.mobileVerified && <span className="ml-1.5 text-xs text-foreground-muted">(not verified yet)</span>}
                  </dd>
                </div>
                {g.alternateMobile && (
                  <div className="flex items-center gap-2">
                    <Phone className="size-3.5 text-foreground-muted" aria-hidden />
                    <dt className="sr-only">Another number</dt>
                    <dd className="text-foreground">+91 {formatMobile(g.alternateMobile)}</dd>
                  </div>
                )}
                {g.email && (
                  <div className="flex items-center gap-2">
                    <AtSign className="size-3.5 text-foreground-muted" aria-hidden />
                    <dt className="sr-only">Email</dt>
                    <dd className="truncate text-foreground">{g.email}</dd>
                  </div>
                )}
                {g.occupation && (
                  <div className="flex items-center gap-2">
                    <BriefcaseBusiness className="size-3.5 text-foreground-muted" aria-hidden />
                    <dt className="sr-only">Occupation</dt>
                    <dd className="text-foreground">{g.occupation}</dd>
                  </div>
                )}
              </dl>
              {/* What Primary means, in one line (2026-12-27, owner): this number signs in to the parent app by a WhatsApp code. */}
              {g.isPrimary && (
                <p className="mt-3 flex items-center gap-2 rounded-lg bg-primary-soft px-3 py-2 text-xs font-semibold text-primary-deep">
                  <Smartphone className="size-3.5 shrink-0" aria-hidden />
                  {PRIMARY_MEANS}
                </p>
              )}
            </li>
          ))}
        </ul>
      </Block>

      <Block icon={HeartHandshake} tone="danger" title="Brothers and sisters" index={3} tip="Other children of the same parents at your school. They are linked through the parent, so nothing is typed twice.">
        {student.siblings.length === 0 ? (
          <p className="text-sm text-foreground-muted">No other child of these parents at your school yet.</p>
        ) : (
          <ul className="flex flex-wrap gap-2" aria-label="Brothers and sisters">
            {student.siblings.map((s) => (
              <li key={s.id}>
                <Link
                  to={`/school/students/${s.id}`}
                  className="group inline-flex items-center gap-2 rounded-xl border border-border bg-surface py-1.5 pl-1.5 pr-3 text-sm shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-card"
                >
                  <StudentAvatar name={s.name} seed={s.admissionNumber} size="sm" />
                  <span className="min-w-0">
                    <span className="block font-semibold text-foreground group-hover:text-primary-deep">{s.name}<StudentTags id={s.id} /></span>
                    <span className="block text-xs text-foreground-muted">{[s.familyRelation, placeLabel(s.className ? { className: s.className, sectionName: s.sectionName, sectionCount: s.sectionCount } : null)].filter(Boolean).join(" · ")}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Block>

      <Block icon={History} tone="info" title="Class history" index={4} tip="One row per academic year. A new year adds a row at promotion; old rows are never changed.">
        <ol className="space-y-2">
          {student.enrolments.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-background/70 px-3 py-2">
              <span className={cn("rounded-lg px-2 py-0.5 text-xs font-bold", e.current ? "bg-success-soft text-success" : "bg-surface-muted text-foreground-muted")}>
                {e.academicYear?.name ?? "Unknown year"}
                {e.current && " · now"}
              </span>
              <span className="text-sm font-semibold text-foreground">{placeLabel(e)}</span>
              {e.rollNumber != null && <span className="text-xs text-foreground-muted">Roll {e.rollNumber}</span>}
              <span className="ml-auto inline-flex items-center gap-1 text-xs text-foreground-muted">
                <CalendarClock className="size-3.5" aria-hidden />
                since {formatDay(e.enrolledAt.slice(0, 10))}
              </span>
            </li>
          ))}
        </ol>
        <MovesList moves={student.moves} />
      </Block>

      <Block icon={MapPin} tone="navy" title="Address" index={5} section="address">
        {addressLines.length > 0 ? (
          <address className="text-sm not-italic leading-relaxed text-foreground">
            {addressLines.map((line, i) => (
              <span key={i} className="block">
                {line}
              </span>
            ))}
          </address>
        ) : (
          <p className="text-sm">{none}</p>
        )}
      </Block>

      <Block icon={student.previousSchool ? School : ClipboardList} tone="primary" title="Previous school" index={6} section="previous">
        {student.previousSchool ? (
          <dl>
            <Row label="School">{student.previousSchool.name}</Row>
            <Row label="Last class">{student.previousSchool.lastClass ?? none}</Row>
            <Row label="TC number">{student.previousSchool.tcNumber ?? none}</Row>
            <Row label="TC date">{student.previousSchool.tcDate ? formatDay(student.previousSchool.tcDate) : none}</Row>
          </dl>
        ) : (
          <p className="text-sm text-foreground-muted">Not given (a first school, or not known).</p>
        )}
      </Block>

      <Block icon={Fingerprint} tone="info" title="IDs and records" index={7} section="ids">
        <dl>
          <Row label="Aadhaar">{student.aadhaarNumber ? <span className="font-mono">{formatAadhaar(student.aadhaarNumber)}</span> : none}</Row>
          <Row label="Samagra ID">{student.samagraId ?? none}</Row>
          <Row label="APAAR ID">{student.apaarId ?? none}</Row>
          <Row label="PEN (UDISE+)">{student.pen ?? none}</Row>
          <Row label="SR / Scholar no.">{student.srNumber ?? none}</Row>
          <Row label="Form no.">{student.formNumber ?? none}</Row>
        </dl>
      </Block>

      <Block icon={HeartPulse} tone="danger" title="More details" index={8} section="more">
        <dl>
          <Row label="Religion">{student.religion ?? none}</Row>
          <Row label="Nationality">{student.nationality ?? none}</Row>
          <Row label="Emergency / WhatsApp">{student.emergencyMobile ? formatMobile(student.emergencyMobile) : none}</Row>
          <Row label="Disability (CWSN)">{student.disability ?? none}</Row>
          <Row label="Medical / allergy">{student.medicalNotes ?? none}</Row>
        </dl>
      </Block>

      {/* A card of its own across the page (2027-01-01, owner: More details was twice as tall as the card beside it). */}
      <Block icon={Wallet} tone="success" title={SECTION_TITLES.fees} index={9} section="fees" className="@2xl:col-span-2">
        <TwoColumns
          rows={[
            { label: "RTE seat", value: yes(student.rteSeat) },
            { label: "BPL family", value: yes(student.bpl) },
            { label: "Hosteler", value: yes(student.hosteler) },
            { label: "Tuition only (not admitted)", value: yes(student.tuitionOnly) },
            { label: "Fee concession", value: <ConcessionValue studentId={student.id} note={student.feeConcession} /> },
            {
              label: "Transport",
              value: (student.bus ? [student.bus.routeName, student.bus.stop, student.bus.vehicle] : [student.transportRoute, student.transportStop]).filter(Boolean).join(" · ") || none,
            },
            // With the school bus: where it picks the student up and drops them (2026-12-27, owner).
            ...(student.bus
              ? [
                  { label: "Student pickup (Bus)", value: student.transportRoute ?? none },
                  { label: "Student drop (Bus)", value: student.transportStop ?? none },
                ]
              : []),
          ]}
        />
      </Block>

      {own.length > 0 && (
        <Block icon={Sparkles} tone="success" title="Your school's own details" index={10} section="own" className="@2xl:col-span-2">
          <TwoColumns rows={own.map((f) => ({ label: f.label, value: ownAnswer(f, student.custom?.[f.key]) }))} />
        </Block>
      )}
    </div>
    </EditContext.Provider>
  );
}
