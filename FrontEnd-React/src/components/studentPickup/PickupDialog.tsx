import { FeatureGate } from "../../features/FeatureGate";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowLeft, Check, Search, UserCheck, UserRound, UserRoundPlus } from "lucide-react";
import type { PickupFamily, PickupStudent } from "../../types";
import { useGetPickupFamilyQuery, useGetPickupStudentsQuery, useReleaseStudentMutation } from "../../redux/api/studentPickupApi";
import { getApiError } from "../../utils/apiErrors";
import { MAX_PHOTO_BYTES, shrinkPhoto } from "../../utils/image";
import { sectionedName } from "../../utils/academics";
import { cn } from "../../utils/helpers";
import { useToast } from "../ui/toast-context";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { Input, Textarea } from "../ui/Input";
import { Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";
import { StudentFace } from "../students/StudentFace";
import { ParentAvatar } from "../teachers/AdultAvatar";
import { ZoomPhoto } from "../ui/ZoomPhoto";
import { StudentTags } from "../students/StudentTags";

/** Who else may come for a child: picked when it is not one of the child's own parents. */
const OTHER_RELATIONS = [
  { value: "Grandmother", label: "Grandmother" },
  { value: "Grandfather", label: "Grandfather" },
  { value: "Brother", label: "Brother" },
  { value: "Sister", label: "Sister" },
  { value: "Aunt", label: "Aunt" },
  { value: "Uncle", label: "Uncle" },
  { value: "Family driver", label: "Family driver" },
  { value: "other", label: "Other relation" },
] as const;

/** "Someone else": the person is not one of the child's parents. */
const SOMEONE_ELSE = "someone-else";
/** Someone who came before (2026-12-28): `earlier:` and the earlier pickup's id. */
const EARLIER = "earlier:";

const placeOf = (place: { className: string; sectionName: string | null; sectionCount: number; rollNumber: number | null } | null) =>
  place ? `${sectionedName(place.className, place.sectionName, place.sectionCount)}${place.rollNumber ? ` · Roll ${place.rollNumber}` : ""}` : "Class not assigned";

const timeOnly = (value: string) => new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).format(new Date(value));

/** Step 1: the name typed, and every child of that name with the class and the father, to pick the right one. */
function FindStudent({ onPick }: { onPick: (student: PickupStudent) => void }) {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setQ(text.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [text]);
  const res = useGetPickupStudentsQuery({ q, page: 1, limit: 12 }, { skip: q.length < 2 });
  const items = res.data?.data.items ?? [];

  return (
    <div className="space-y-3">
      <Field id="pickup-find" label="Student's name">
        <Input id="pickup-find" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Type the name or admission number" icon={Search} autoComplete="off" />
      </Field>
      {q.length < 2 ? null : res.isFetching && items.length === 0 ? (
        <div className="space-y-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : res.error ? (
        <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not find students."}</p>
      ) : items.length === 0 ? (
        <p className="py-4 text-center text-sm text-foreground-muted">No student of this name.</p>
      ) : (
        <ul className="max-h-80 space-y-2 overflow-y-auto" aria-label="Students found">
          {items.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                disabled={!s.place}
                onClick={() => onPick(s)}
                className="flex w-full items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-left transition-colors hover:border-primary/40 hover:bg-primary-soft/40 disabled:opacity-60"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center text-sm font-semibold text-foreground">
<span className="truncate">{s.name}</span>
<StudentTags id={s.id} />
</span>
                  <span className="block truncate text-xs text-foreground-muted">
                    {placeOf(s.place)}
                    {s.fatherName ? ` · Father: ${s.fatherName}` : ""}
                  </span>
                </span>
                {s.pickup.pickedUp && <span className="shrink-0 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success">Picked up</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One of the child's parents, or "Someone else": a card to choose who has come. */
function WhoCard({ chosen, onChoose, title, sub, picture }: { chosen: boolean; onChoose: () => void; title: string; sub: string; picture: React.ReactNode }) {
  return (
    <div
      role="radio"
      tabIndex={0}
      aria-checked={chosen}
      aria-label={`${title}, ${sub}`}
      onClick={onChoose}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onChoose();
        }
      }}
      className={cn(
        "flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 p-3 text-center transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
        chosen ? "border-primary bg-primary-soft/50" : "border-border bg-surface hover:border-primary/40"
      )}
    >
      <span className="flex size-20 items-center justify-center overflow-hidden rounded-full border-2 border-surface bg-surface-muted shadow-sm">{picture}</span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-bold text-foreground">{title}</span>
        <span className="block text-xs text-foreground-muted">{sub}</span>
      </span>
      {chosen && <Check className="size-4 text-primary" aria-hidden />}
    </div>
  );
}

/** Step 2: the child and their parents' photos, who has come, an optional photo of that person, and Save. */
function RecordPickup({ family, onBack, onSaved }: { family: PickupFamily; onBack?: () => void; onSaved: () => void }) {
  const [release] = useReleaseStudentMutation({ fixedCacheKey: "pickup-record" });
  const { push } = useToast();
  const [who, setWho] = useState<string>("");
  const [name, setName] = useState("");
  const [relationChoice, setRelationChoice] = useState("");
  const [otherRelation, setOtherRelation] = useState("");
  const [mobile, setMobile] = useState("");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const { student, guardians } = family;
  const parent = guardians.find((g) => g.id === who);
  const someoneElse = who === SOMEONE_ELSE;
  const before = who.startsWith(EARLIER) ? family.earlier?.find((e) => EARLIER + e.id === who) : undefined;

  async function choosePhoto(file?: File) {
    setPhoto(null);
    setProblem(null);
    if (!file) return;
    setPreparing(true);
    try {
      const small = await shrinkPhoto(file);
      if (small.size > MAX_PHOTO_BYTES) setProblem("The photo is too big. Choose a smaller picture.");
      else setPhoto(small);
    } finally {
      setPreparing(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!who) {
      setError("Choose who has come for the child.");
      return;
    }
    const relation = someoneElse ? (relationChoice === "other" ? otherRelation.trim() : relationChoice) : before ? before.relation : parent!.relation;
    if (someoneElse && name.trim().length < 2) {
      setError("Enter the name of the person who has come.");
      return;
    }
    if (someoneElse && relation.length < 2) {
      setError(relationChoice === "other" ? "Enter how this person is related to the child." : "Choose how this person is related to the child.");
      return;
    }
    const body = new FormData();
    body.append("pickedUpByName", someoneElse ? name.trim() : before ? before.name : parent!.name);
    body.append("relation", relation);
    if (parent) body.append("guardianId", parent.id);
    // The server keeps their saved number and photo, unless a new photo is taken now.
    if (before) body.append("earlierId", before.id);
    body.append("mobile", someoneElse ? mobile.replace(/\D/g, "") : "");
    body.append("note", note.trim());
    if (photo) body.append("photo", photo, "pickup-photo.jpg");
    try {
      await release({ id: student.id, body }).unwrap();
      push("success", `${student.name} is picked up. The parent is told on the app.`);
      onSaved();
    } catch (err) {
      setError(getApiError(err)?.message ?? "Could not record this pickup. Please try again.");
    }
  }

  return (
    <form id="pickup-record-form" onSubmit={submit} className="space-y-4">
      <div className="flex items-center gap-3 rounded-xl bg-primary-soft/50 px-4 py-3">
        <StudentFace gender={student.gender} photo={student.photo} name={student.name} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center font-semibold text-foreground">
<span className="truncate">{student.name}</span>
<StudentTags id={student.id} />
</p>
          <p className="text-sm text-foreground-muted">
            {student.admissionNumber} · {placeOf(student.place)}
          </p>
        </div>
        {onBack && (
          <Button type="button" variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft className="size-4" aria-hidden /> Change
          </Button>
        )}
      </div>
      <ModalError message={error} />
      {family.pickup ? (
        <p className="rounded-xl bg-success-soft px-4 py-3 text-sm font-semibold text-success">
          Picked up today at {timeOnly(family.pickup.releasedAt)} by {family.pickup.pickedUpByName} ({family.pickup.relation}).
        </p>
      ) : (
        <>
          <div>
            <p className="mb-2 text-sm font-semibold text-foreground">Who has come?</p>
            <div role="radiogroup" aria-label="Who has come" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {guardians.map((g) => (
                <WhoCard
                  key={g.id}
                  chosen={who === g.id}
                  onChoose={() => setWho(g.id)}
                  title={g.name}
                  sub={g.relation}
                  picture={g.photo ? <ZoomPhoto src={g.photo} alt={`Photo of ${g.name}`} title={`${g.name} (${g.relation})`} /> : <ParentAvatar relation={g.relation} />}
                />
              ))}
              {family.earlier?.map((e) => (
                <WhoCard
                  key={e.id}
                  chosen={who === EARLIER + e.id}
                  onChoose={() => setWho(EARLIER + e.id)}
                  title={e.name}
                  sub={`${e.relation} · came before`}
                  picture={e.photo ? <ZoomPhoto src={e.photo} alt={`Photo of ${e.name}`} title={`${e.name} (${e.relation})`} /> : <UserRound className="size-8 text-foreground-muted" aria-hidden />}
                />
              ))}
              <WhoCard
                chosen={someoneElse}
                onChoose={() => setWho(SOMEONE_ELSE)}
                title="Someone else"
                sub="A relative or another person"
                picture={<UserRoundPlus className="size-8 text-foreground-muted" aria-hidden />}
              />
            </div>
          </div>
          {someoneElse && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="pickup-name" label="Who is it?">
                <Input id="pickup-name" autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" />
              </Field>
              <Field id="pickup-relation" label="Relation to the child">
                <Select id="pickup-relation" value={relationChoice} onChange={(v) => { setRelationChoice(v); if (v !== "other") setOtherRelation(""); }} placeholder="Select relation" options={OTHER_RELATIONS} />
              </Field>
              {relationChoice === "other" && (
                <Field id="pickup-other-relation" label="Other relation">
                  <Input id="pickup-other-relation" maxLength={40} value={otherRelation} onChange={(e) => setOtherRelation(e.target.value)} placeholder="For example neighbour" />
                </Field>
              )}
              <Field id="pickup-mobile" label="Mobile number" optional>
                <Input id="pickup-mobile" type="tel" inputMode="numeric" prefix="+91" maxLength={10} value={mobile} onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="10-digit number" />
              </Field>
            </div>
          )}
          {who && (
            <>
              <Field id="pickup-photo" label={before?.photo ? "A new photo, if the person looks different" : "Photo of the person, with their permission"} optional>
                <FeatureGate feature="photoUpload" className="block">
                  <input
                    id="pickup-photo"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    onChange={(e) => void choosePhoto(e.currentTarget.files?.[0])}
                    className="block w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary-soft file:px-3 file:py-1.5 file:font-semibold file:text-primary"
                  />
                </FeatureGate>
                {preparing && <p className="mt-1 text-xs text-foreground-muted">Preparing photo…</p>}
                {problem && <p className="mt-1 text-xs font-medium text-danger">{problem}</p>}
                {preview && (
                  <span className="mt-3 block size-24 overflow-hidden rounded-xl">
                    <ZoomPhoto src={preview} alt="The person who has come" title="The person who has come" />
                  </span>
                )}
              </Field>
              <Field id="pickup-note" label="Note" optional>
                <Textarea id="pickup-note" rows={2} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a short note" />
              </Field>
            </>
          )}
        </>
      )}
    </form>
  );
}

/**
 * Pickup (2026-12-27, the owner): type the child's name, pick the right child (the class and the father tell two of one name apart), see the
 * child's parents with the photos the school saved, choose who has come (a parent, or someone else with a name and a relation), take their
 * photo with their permission if wanted, and Save. The parent is told on the app. Opened with `student` from the list's Release, it starts
 * at the child.
 */
export function PickupDialog({ student, onClose }: { student?: PickupStudent | null; onClose: () => void }) {
  const [chosen, setChosen] = useState<string | null>(student?.id ?? null);
  const family = useGetPickupFamilyQuery(chosen ?? "", { skip: !chosen });
  const [, { isLoading }] = useReleaseStudentMutation({ fixedCacheKey: "pickup-record" });
  const done = !!family.data?.data.pickup;

  return (
    <AppModal
      title="Pickup"
      icon={UserCheck}
      size="lg"
      busy={isLoading}
      onClose={onClose}
      footer={
        <>
          <CancelButton onClose={onClose}>{done ? "Close" : "Cancel"}</CancelButton>
          {chosen && family.data && !done && (
            <Button type="submit" form="pickup-record-form" loading={isLoading}>
              <Check className="size-4" aria-hidden /> Save pickup
            </Button>
          )}
        </>
      }
    >
      {!chosen ? (
        <FindStudent onPick={(s) => setChosen(s.id)} />
      ) : family.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-36" />
        </div>
      ) : family.error || !family.data ? (
        <ModalError message={getApiError(family.error)?.message ?? "Could not open this student."} />
      ) : (
        <RecordPickup family={family.data.data} onBack={student ? undefined : () => setChosen(null)} onSaved={onClose} />
      )}
    </AppModal>
  );
}
