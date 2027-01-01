import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { Ban, Check, FileDown, IndianRupee, Pencil, Search, Trash2, Users, Wallet, X } from "lucide-react";
import { DownloadPaper } from "../../components/accounts/DownloadPaper";
import { CancelReceiptDialog, CollectDialog, EventDialog, ReceiptWindow } from "../../components/events/EventDialogs";
import { EVENT_MODE_NAMES, EVENT_STATUS_LOOK, ROW_LOOK, eventDays, forWhom, moneyWords } from "../../components/events/look";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { AppModal } from "../../components/ui/AppModal";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { ChipPicker } from "../../components/ui/ChipPicker";
import { Input } from "../../components/ui/Input";
import { PageTabs } from "../../components/ui/PageTabs";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { StatCard } from "../../components/ui/StatCard";
import { useToast } from "../../components/ui/toast-context";
import { useCan } from "../../hooks/useCan";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useGetEventQuery, useGetEventReceiptsQuery, useGetEventStudentsQuery, useRemoveEventMutation, useSetEventChoiceMutation } from "../../redux/api/eventsApi";
import type { EventReceipt, EventStudent, EventStudentShow, SchoolEvent } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { rupees } from "../../utils/fees";
import { StudentTags } from "../../components/students/StudentTags";

const TH = "whitespace-nowrap px-4 py-3 text-left text-[13.5px] font-semibold text-foreground";
const ALL = "all";

/**
 * One event (docs/events.md): what it is and what came in, its children (filter by class, what they owe, a name) with **Take money** for each
 * (and Yes / No for an event only some join), and its receipts. Changing or taking off the event is for those who make events.
 */
export default function EventDetail() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "receipts" ? "receipts" : "children";
  const res = useGetEventQuery(id);
  const event = res.data?.data;
  const can = useCan();
  const readOnly = useReadOnlyYear();
  const mayMake = can("events.manage") && !readOnly;
  const mayCollect = (can("events.collect") || can("events.manage")) && !readOnly;
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);

  if (res.isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  if (!event) {
    return (
      <div className="space-y-5">
        <StudentFormHeader title="Event" crumbs={[{ label: "Events & functions", to: "/events" }]} />
        <Card className="py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the event."}</Card>
      </div>
    );
  }
  const f = event.figures;
  const look = EVENT_STATUS_LOOK[event.status];

  return (
    <div className="space-y-5">
      <StudentFormHeader
        title={event.title}
        crumbs={[{ label: "Events & functions", to: "/events" }]}
        actions={
          mayMake ? (
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil className="size-4" aria-hidden />
                Change
              </Button>
              <Button variant="ghost" aria-label={`Take off ${event.title}`} className="hover:text-danger" onClick={() => setRemoving(true)}>
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </div>
          ) : undefined
        }
      />

      <Card className="flex flex-wrap items-start justify-between gap-3 p-5">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-semibold text-foreground">
            {eventDays(event)} · {forWhom(event)}
          </p>
          <p className="text-sm text-foreground">
            {moneyWords(event)}
            {event.charge?.dueDate && <span className="text-foreground-muted"> · Pay by {formatDay(event.charge.dueDate)}</span>}
          </p>
          {event.note && <p className="text-sm text-foreground-muted">{event.note}</p>}
        </div>
        <Badge tone={look.tone}>{look.label}</Badge>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={event.participation === "optional" ? "Joining" : "Children"} value={f.joining} icon={Users} tone="primary" hint={event.participation === "optional" ? `${f.notJoining} not joining · ${f.notAsked} not asked` : undefined} />
        {event.charge && (
          <>
            <StatCard label="Paid" value={f.paid} icon={Check} tone="success" hint={f.part ? `${f.part} part paid · ${f.due} due` : `${f.due} due`} />
            <StatCard label="Collected" value={rupees(f.collected)} icon={Wallet} tone="success" hint={`of ${rupees(f.expected)}`} />
            <StatCard label="Still to collect" value={rupees(f.left)} icon={IndianRupee} tone="warning" />
          </>
        )}
      </div>

      {event.charge ? (
        <PageTabs
          label="Children or receipts"
          value={tab}
          onChange={(t) => setParams(t === "receipts" ? { tab: "receipts" } : {}, { replace: true })}
          tabs={[
            { id: "children", label: "Children" },
            { id: "receipts", label: "Receipts" },
          ]}
        />
      ) : null}
      {tab === "receipts" && event.charge ? <ReceiptsTab event={event} mayCancel={mayMake} /> : <ChildrenTab event={event} mayCollect={mayCollect} />}

      {editing && <EventDialog event={event} onClose={() => setEditing(false)} />}
      {removing && <RemoveEventDialog event={event} onClose={() => setRemoving(false)} />}
    </div>
  );
}

function ChildrenTab({ event, mayCollect }: { event: SchoolEvent; mayCollect: boolean }) {
  const [classId, setClassId] = useState(ALL);
  const [show, setShow] = useState<EventStudentShow>("all");
  const [typed, setTyped] = useState("");
  const q = useDebouncedValue(typed.trim());
  const res = useGetEventStudentsQuery({ id: event.id, classId: classId === ALL ? undefined : classId, show, q });
  const [collecting, setCollecting] = useState<EventStudent | null>(null);
  const [choose, choosing] = useSetEventChoiceMutation();
  const { push } = useToast();
  const items = res.data?.data.items;
  const optional = event.participation === "optional";
  // The classes to filter by: the event's, or (whole school) the ones its children are in.
  const classes = event.everyone ? [] : event.classIds.map((cid, i) => ({ value: cid, label: event.classNames[i] }));
  const shows = [
    { value: "all", label: "All" },
    ...(event.charge ? [{ value: "due", label: "Due" }, { value: "paid", label: "Paid" }] : []),
    ...(optional ? [{ value: "joining", label: "Joining" }, { value: "not_joining", label: "Not joining" }, { value: "not_asked", label: "Not asked" }] : []),
  ];

  async function say(s: EventStudent, joining: boolean | null) {
    try {
      await choose({ id: event.id, studentId: s.studentId, joining }).unwrap();
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground-muted" aria-hidden />
          <Input aria-label="Search a child" placeholder="Name, admission no. or mobile" className="pl-9" value={typed} onChange={(e) => setTyped(e.target.value)} />
        </div>
        {classes.length > 1 && (
          <div className="w-48">
            <Select aria-label="Class" value={classId} onChange={setClassId} options={[{ value: ALL, label: "All classes" }, ...classes]} />
          </div>
        )}
        {shows.length > 1 && <ChipPicker label="Show" compact value={show} onChange={(v) => setShow(v as EventStudentShow)} options={shows} />}
      </div>

      {res.isLoading ? (
        <Skeleton className="h-48 rounded-2xl" />
      ) : !items ? (
        <Card className="py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the children."}</Card>
      ) : items.length === 0 ? (
        <Card className="py-10 text-center text-sm text-foreground-muted">No child here</Card>
      ) : (
        <Card className="relative overflow-x-auto">
          <table aria-label="Children" className="w-full min-w-[52rem] border-collapse text-sm">
            <thead className="border-b border-border bg-background">
              <tr>
                {["Child", "Class", "Parent", "Status", ...(event.charge ? ["Paid", "Due"] : []), ""].map((h, i) => (
                  <th key={i} scope="col" className={TH}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((s) => {
                const look = ROW_LOOK[s.status];
                const canTake = mayCollect && !!event.charge && (s.status === "due" || s.status === "part" || s.status === "not_asked");
                return (
                  <tr key={s.studentId} aria-label={s.name} className="border-t border-surface-muted align-middle first:border-t-0">
                    <td className="px-4 py-3">
                      <span className="block font-semibold text-foreground">{s.name}<StudentTags id={s.studentId} /></span>
                      <span className="block text-xs text-foreground-muted">
                        {s.admissionNumber}
                        {s.left && " · Left"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">{s.classLabel}</td>
                    <td className="px-4 py-3">
                      {s.guardian ? (
                        <>
                          <span className="block">{s.guardian.name}</span>
                          {s.guardian.mobile && (
                            <a href={`tel:${s.guardian.mobile}`} className="block text-xs text-primary hover:underline">
                              {s.guardian.mobile}
                            </a>
                          )}
                        </>
                      ) : (
                        <span className="text-foreground-muted">–</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <Badge tone={look.tone}>{look.label}</Badge>
                    </td>
                    {event.charge && (
                      <>
                        <td className="whitespace-nowrap px-4 py-3 font-semibold">{s.paid ? rupees(s.paid) : "–"}</td>
                        <td className="whitespace-nowrap px-4 py-3">{s.due ? rupees(s.due) : "–"}</td>
                      </>
                    )}
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <span className="inline-flex items-center gap-1">
                        {mayCollect && optional && s.paid === 0 && s.choice !== "yes" && (
                          <Button variant="outline" size="sm" aria-label={`${s.name} is joining`} disabled={choosing.isLoading} onClick={() => void say(s, true)}>
                            <Check className="size-4" aria-hidden />
                            Yes
                          </Button>
                        )}
                        {mayCollect && optional && s.paid === 0 && s.choice !== "no" && (
                          <Button variant="ghost" size="sm" aria-label={`${s.name} is not joining`} disabled={choosing.isLoading} onClick={() => void say(s, false)}>
                            <X className="size-4" aria-hidden />
                            No
                          </Button>
                        )}
                        {canTake && (
                          <Button size="sm" aria-label={`Take money from ${s.name}`} onClick={() => setCollecting(s)}>
                            <IndianRupee className="size-4" aria-hidden />
                            Take money
                          </Button>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      {collecting && <CollectDialog event={event} student={collecting} onClose={() => setCollecting(null)} />}
    </>
  );
}

function ReceiptsTab({ event, mayCancel }: { event: SchoolEvent; mayCancel: boolean }) {
  const res = useGetEventReceiptsQuery(event.id);
  const [open, setOpen] = useState<EventReceipt | null>(null);
  const [cancelling, setCancelling] = useState<EventReceipt | null>(null);
  const items = res.data?.data.items;
  if (res.isLoading) return <Skeleton className="h-48 rounded-2xl" />;
  if (!items) return <Card className="py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the receipts."}</Card>;
  if (items.length === 0) return <Card className="py-10 text-center text-sm text-foreground-muted">No money taken yet</Card>;
  return (
    <>
      <Card className="relative overflow-x-auto">
        <table aria-label="Receipts" className="w-full min-w-[48rem] border-collapse text-sm">
          <thead className="border-b border-border bg-background">
            <tr>
              {["Number", "Date", "Child", "Paid by", "Taken by", "Amount", ""].map((h, i) => (
                <th key={i} scope="col" className={TH}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((r) => {
              const off = r.status === "cancelled";
              return (
                <tr key={r.id} className="border-t border-surface-muted align-middle first:border-t-0">
                  <td className="whitespace-nowrap px-4 py-3 text-foreground-secondary">{r.number}</td>
                  <td className="whitespace-nowrap px-4 py-3">{formatDay(r.paidOn)}</td>
                  <td className="px-4 py-3">
                    <span className={off ? "line-through" : "font-medium"}>{r.studentName}</span><StudentTags id={r.studentId} />
                    {r.cancelled && <span className="block text-xs text-danger">Cancelled: {r.cancelled.reason}</span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-foreground-secondary">
                    {EVENT_MODE_NAMES[r.mode]}
                    {r.reference ? ` ${r.reference}` : ""}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-foreground-secondary">{r.receivedBy}</td>
                  <td className={off ? "whitespace-nowrap px-4 py-3 text-right text-foreground-muted line-through" : "whitespace-nowrap px-4 py-3 text-right font-semibold"}>{rupees(r.amount)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <Button variant="outline" size="sm" aria-label={`Receipt ${r.number}`} onClick={() => setOpen(r)}>
                      <FileDown className="size-4" aria-hidden />
                      Receipt
                    </Button>
                    <DownloadPaper kind="event-receipt" id={r.id} number={r.number} />
                    {mayCancel && !off && (
                      <Button variant="ghost" size="sm" aria-label={`Cancel ${r.number}`} onClick={() => setCancelling(r)}>
                        <Ban className="size-4" aria-hidden />
                      </Button>
                    )}
                    {off && <Badge tone="danger">Cancelled</Badge>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      {open && <ReceiptWindow receipt={open} onClose={() => setOpen(null)} />}
      {cancelling && <CancelReceiptDialog receipt={cancelling} onClose={() => setCancelling(null)} />}
    </>
  );
}

/** Takes off an event no money was taken for (the server refuses one with receipts, and says so). */
function RemoveEventDialog({ event, onClose }: { event: SchoolEvent; onClose: () => void }) {
  const [remove, state] = useRemoveEventMutation();
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const { push } = useToast();
  async function send() {
    try {
      await remove(event.id).unwrap();
      push("success", `${event.title} taken off`);
      navigate("/events", { replace: true });
    } catch (err) {
      setError(getApiError(err)?.message ?? "Could not take it off. Please try again.");
    }
  }
  return (
    <AppModal
      title={`Take off ${event.title}?`}
      icon={Trash2}
      tone="danger"
      size="sm"
      busy={state.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={state.isLoading}>
            Keep it
          </Button>
          <Button variant="danger" onClick={() => void send()} loading={state.isLoading}>
            Take off
          </Button>
        </>
      }
    >
      <p className="text-sm">It goes from the list and the calendar.</p>
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </AppModal>
  );
}
