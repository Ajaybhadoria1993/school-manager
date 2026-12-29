import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { GraduationCap, Mail, Pencil, Phone } from "lucide-react";
import { InquiryDialog } from "../../components/inquiries/InquiryDialog";
import { ThankButton } from "../../components/inquiries/ThankOnWhatsApp";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { DateBox } from "../../components/ui/DateBox";
import { Field } from "../../components/ui/Field";
import { Textarea } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/toast-context";
import { INQUIRY_STATUS_OPTIONS, INQUIRY_TONE, isOpenInquiry } from "../../constants/inquiries";
import { useCan, useCanWriteInquiries } from "../../hooks/useCan";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useAddFollowUpMutation, useGetInquiryQuery } from "../../redux/api/inquiriesApi";
import type { Inquiry, InquiryChild, InquiryStatus } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { addDays } from "../../utils/calendar";
import { getApiError } from "../../utils/apiErrors";
import { todayInIndia } from "../../utils/students";
import { LeaveGuard } from "../../components/ui/LeaveGuard";

const LINE = "flex justify-between gap-4 border-t border-surface-muted py-2.5 text-sm first:border-t-0";

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (!value) return null;
  return (
    <div className={LINE}>
      <dt className="text-foreground-muted">{label}</dt>
      <dd className="text-right font-medium text-foreground">{value}</dd>
    </div>
  );
}

/** What was said to the family this time, the status after it and the next day to ring: one Save adds it to the history. */
function FollowUpForm({ inquiry }: { inquiry: Inquiry }) {
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<InquiryStatus>(inquiry.status === "new" ? "follow_up" : inquiry.status);
  const [next, setNext] = useState(inquiry.nextFollowUp ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [add, adding] = useAddFollowUpMutation();
  const { push } = useToast();
  const today = todayInIndia();
  const closing = status === "admitted" || status === "not_interested";

  async function save() {
    setProblem(null);
    if (!note.trim()) return setProblem("Write what was said");
    try {
      await add({ id: inquiry.id, body: { note: note.trim(), status, ...(closing ? {} : next !== (inquiry.nextFollowUp ?? "") ? { nextFollowUp: next || null } : {}) } }).unwrap();
      setNote("");
      push("success", "Follow-up saved");
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  return (
    <Card className="space-y-4 p-5">
      <LeaveGuard when={note.trim() !== ""} />
      <h2 className="text-section-heading">Add a follow-up</h2>
      <Field id="fu-note" label="What was said" error={problem ?? undefined}>
        <Textarea id="fu-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="fu-status" label="Now">
          <Select id="fu-status" value={status} options={INQUIRY_STATUS_OPTIONS} onChange={(v) => setStatus(v as InquiryStatus)} />
        </Field>
        {!closing && (
          <Field id="fu-next" label="Ring them again on" optional>
            <DateBox
              id="fu-next"
              label="follow-up day"
              value={next}
              onChange={setNext}
              min={next && next < today ? undefined : today}
              shortcuts={[
                { label: "Tomorrow", value: addDays(today, 1) },
                { label: "In a week", value: addDays(today, 7) },
              ]}
            />
          </Field>
        )}
      </div>
      <div className="flex justify-end">
        <Button onClick={() => void save()} loading={adding.isLoading}>
          Save follow-up
        </Button>
      </div>
    </Card>
  );
}

const GENDER_WORD = { male: "Boy", female: "Girl", other: "Other" } as const;

/** One child the family asked about, with their own Admit (or "Admitted" once they are). */
function ChildCard({ child, title, onAdmit }: { child: InquiryChild; title: string; onAdmit?: () => void }) {
  return (
    <Card className="p-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-section-heading">{title}</h2>
        {child.admittedStudentId ? (
          <Badge tone="success">Admitted</Badge>
        ) : (
          onAdmit && (
            <Button variant="secondary" size="sm" onClick={onAdmit}>
              <GraduationCap className="size-4" aria-hidden />
              Admit
            </Button>
          )
        )}
      </div>
      <dl>
        <Row label="Name" value={child.name} />
        <Row label="Class wanted" value={child.className} />
        <Row label="Date of birth" value={child.dob && formatDay(child.dob)} />
        <Row label="Boy or girl" value={child.gender && GENDER_WORD[child.gender]} />
        <Row label="Present school" value={child.previousSchool} />
      </dl>
    </Card>
  );
}

/**
 * One inquiry (`/inquiries/:id`): the family on the left with each child below it, the talks with them (newest first) and the form for the next
 * one on the right. Each child has an Admit (2026-12-29): it starts Add student with what the family said about that child (and, once a child
 * of theirs is admitted, with that child's parents and address), and the inquiry is closed once every child is admitted.
 */
export default function InquiryDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const readOnly = useReadOnlyYear();
  const can = useCan();
  const mayWrite = useCanWriteInquiries() && !readOnly;
  const mayAdmit = mayWrite && can("students.add");
  const res = useGetInquiryQuery(id, { refetchOnMountOrArgChange: true });
  const [editing, setEditing] = useState(false);
  const i = res.data?.data;
  const open = i && isOpenInquiry(i.status);

  if (res.isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  if (!i)
    return (
      <Card className="flex flex-col items-center gap-3 py-10 text-center">
        <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load this inquiry."}</p>
        <Button variant="outline" onClick={() => navigate("/inquiries")}>
          Back to inquiries
        </Button>
      </Card>
    );

  return (
    <div className="space-y-5">
      <StudentFormHeader
        title={i.childName}
        subtitle={i.number}
        crumbs={[
          { label: "Dashboard", to: "/dashboard" },
          { label: "Inquiries", to: "/inquiries" },
        ]}
        current={i.number}
        actions={
          <>
            {mayWrite && open && <ThankButton to={{ id: i.id, name: i.parentName, mobile: i.mobile }} />}
            {mayWrite && (
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil className="size-4" aria-hidden />
                Edit
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Card className="space-y-1 p-5">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge tone={INQUIRY_TONE[i.status]}>{i.statusLabel}</Badge>
              {i.overdue && <Badge tone="danger">Ring now</Badge>}
            </div>
            <dl>
              <Row label="Parent" value={i.parentName} />
              <Row
                label="Mobile"
                value={
                  <a href={`tel:${i.mobile}`} className="inline-flex items-center gap-1 hover:text-primary">
                    <Phone className="size-3.5" aria-hidden />
                    {i.mobile}
                  </a>
                }
              />
              <Row
                label="Email"
                value={
                  i.email && (
                    <a href={`mailto:${i.email}`} className="inline-flex items-center gap-1 hover:text-primary">
                      <Mail className="size-3.5" aria-hidden />
                      {i.email}
                    </a>
                  )
                }
              />
              <Row label="Session" value={i.session} />
              <Row label="Heard from" value={i.sourceLabel} />
              <Row label="Ring again on" value={i.nextFollowUp && formatDay(i.nextFollowUp)} />
              <Row label="Written by" value={`${i.createdBy}, ${formatDay(i.createdAt.slice(0, 10))}`} />
            </dl>
            {i.notes && <p className="whitespace-pre-line border-t border-surface-muted pt-3 text-sm text-foreground-secondary">{i.notes}</p>}
          </Card>
          {i.children.map((c, n) => (
            <ChildCard
              key={c.id}
              child={c}
              title={i.children.length > 1 ? `Child ${n + 1}` : "Child"}
              onAdmit={mayAdmit && open ? () => navigate("/school/students/new", { state: { fromInquiry: i, inquiryChildId: c.id } }) : undefined}
            />
          ))}
        </div>

        <div className="space-y-5">
          {mayWrite && <FollowUpForm key={`${i.status}-${i.followUps.length}`} inquiry={i} />}
          <Card className="p-5">
            <h2 className="text-section-heading">Talks with the family</h2>
            {i.followUps.length === 0 ? (
              <p className="mt-3 text-sm text-foreground-muted">Nothing yet.</p>
            ) : (
              <ol className="mt-3 space-y-4">
                {i.followUps.map((f) => (
                  <li key={f.id} className="border-l-2 border-primary/30 pl-4">
                    <p className="text-xs text-foreground-muted">
                      {formatDay(f.at.slice(0, 10))} · {f.by} · <Badge tone={INQUIRY_TONE[f.status]}>{f.statusLabel}</Badge>
                    </p>
                    <p className="mt-1 whitespace-pre-line text-sm text-foreground">{f.note}</p>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>

      {editing && <InquiryDialog inquiry={i} onClose={() => setEditing(false)} />}
    </div>
  );
}
