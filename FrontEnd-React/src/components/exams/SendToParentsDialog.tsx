import { useState } from "react";
import { Smartphone, TriangleAlert } from "lucide-react";
import { useGetReleaseQuery, useSendToParentsMutation, useTakeBackFromParentsMutation } from "../../redux/api/examsApi";
import type { ReleaseChild, ReleaseSheet } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { RESULT_TABLE } from "../../utils/exams";
import { rupees } from "../../utils/fees";
import { clearOf, noPaperLine, owingOf, sentWords } from "../../utils/release";
import { ConfirmModal } from "../classes/ConfirmModal";
import { AppModal } from "../ui/AppModal";
import { Badge } from "../ui/Badge";
import { Button, quietButtonClass } from "../ui/Button";
import { Notice } from "../ui/Notice";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";
import { useAsk } from "../ui/useAsk";
import { StudentTags } from "../students/StudentTags";

/**
 * Sending a class's results to the parents' app (2026-12-22, the owner: "by default parent nahi dekh sakta; school dekhe ki fees submit hai, ya kisi bhi condition mein
 * bhej de"). Every child with what is due on their fees; the children with no due are ticked. Send asks first (2026-12-31, the owner): the children with fees due are
 * named there with a blank box each, and only the ones ticked go too.
 */
export function SendToParentsDialog({ examId, classId, sectionId, label, onClose }: { examId: string; classId: string; sectionId: string | null; label: string; onClose: () => void }) {
  const res = useGetReleaseQuery({ examId, classId, sectionId }, { refetchOnMountOrArgChange: true });
  const data = res.currentData?.data;
  if (data) return <Sheet data={data} place={{ examId, classId, sectionId }} label={label} onClose={onClose} />;
  return (
    <AppModal title={`Send to parent app · ${label}`} icon={Smartphone} size="lg" onClose={onClose}>
      {res.error && !res.isFetching ? <p className="py-6 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the class."}</p> : <Skeleton className="h-48 rounded-2xl" />}
    </AppModal>
  );
}

function Sheet({ data, place, label, onClose }: { data: ReleaseSheet; place: { examId: string; classId: string; sectionId: string | null }; label: string; onClose: () => void }) {
  const [takeBack, taking] = useTakeBackFromParentsMutation();
  const toast = useToast();
  const sure = useAsk();
  // The children with no due are ticked to begin with: the usual case is one click.
  const [picked, setPicked] = useState<Set<string>>(() => new Set(clearOf(data.children)));
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const busy = taking.isLoading;
  const clear = clearOf(data.children);
  const owing = owingOf(data.children);
  const shut = !data.ready || data.everyoneSees;
  const sentCount = data.children.filter((c) => c.sent).length;
  // Read from the list as it is now: a child whose fee fell due meanwhile is asked about, not sent.
  const chosen = clear.filter((id) => picked.has(id));

  const flip = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };

  async function takeBackOne(id: string, name: string) {
    setFailed(null);
    try {
      await takeBack({ ...place, studentIds: [id] }).unwrap();
      toast.push("success", `${name} is taken back from the parent app.`);
    } catch (err) {
      setFailed(getApiError(err)?.message ?? "Could not take back. Please try again.");
    }
  }

  return (
    <AppModal
      title={`Send to parent app · ${label}`}
      icon={Smartphone}
      size="cover"
      busy={busy}
      asks={false}
      onClose={onClose}
      footer={
        <>
          {failed && (
            <p role="alert" className="mr-auto text-sm font-semibold text-danger">
              {failed}
            </p>
          )}
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Close
          </Button>
          <Button onClick={() => setAsking(true)} disabled={shut || busy || (chosen.length === 0 && owing.length === 0)}>
            Send to parent app
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">
        {`${data.exam.name}: parents see their child's marks and report card only after you send it. ${sentCount} of ${data.children.length} sent so far.`}
      </p>
      {data.everyoneSees && (
        <p role="status" className="rounded-xl border border-border bg-surface-muted/50 px-4 py-2 text-sm font-semibold text-foreground">
          Every parent of this class already sees the report cards (they were published before children could be sent one by one). Take the class back from the exam's Result page to choose child by child.
        </p>
      )}
      {!data.ready && (
        <p role="status" className="rounded-xl border border-border bg-surface-muted/50 px-4 py-2 text-sm font-semibold text-foreground-muted">
          {`Marks still to come: ${data.waiting.map((w) => `${w.subject} (${w.left} left)`).join(", ")}. Children can be sent once every mark is in.`}
        </p>
      )}
      {data.children.length === 0 ? (
        <p className="py-8 text-center text-sm font-semibold text-foreground-muted">No student is in this class yet.</p>
      ) : (
        <>
          {!shut && clear.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={() => setPicked(new Set(chosen.length === clear.length ? [] : clear))}>
                {chosen.length === clear.length ? "Clear all" : "Select all"}
              </Button>
            </div>
          )}
          <div className="relative overflow-x-auto rounded-xl border border-border">
            <table aria-label={`Results of ${label} for the parent app`} className={RESULT_TABLE}>
              <thead className="bg-surface-muted/50 text-left text-xs font-bold uppercase tracking-wide text-foreground-muted">
                <tr>
                  <th scope="col" className="w-12 px-4 py-3"><span className="sr-only">Send</span></th>
                  <th scope="col" className="hidden w-20 px-4 py-3 sm:table-cell">Roll no.</th>
                  <th scope="col" className="min-w-36 px-4 py-3">Student</th>
                  <th scope="col" className="min-w-32 px-4 py-3">Fees</th>
                  <th scope="col" className="min-w-48 px-4 py-3">Parent app</th>
                </tr>
              </thead>
              <tbody>
                {data.children.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2">
                      {!c.sent && c.fees.dueNow <= 0 && (
                        <input type="checkbox" className="size-4 accent-primary" aria-label={`Send ${c.name}`} checked={picked.has(c.id)} disabled={shut || busy} onChange={() => flip(c.id)} />
                      )}
                    </td>
                    <td className="hidden px-4 py-2 font-semibold text-foreground sm:table-cell">{c.rollNumber ?? "–"}</td>
                    <td className="px-4 py-2">
                      <span className="block font-semibold text-foreground">{c.name}<StudentTags id={c.id} /></span>
                      <span className="block text-xs text-foreground-muted">{c.admissionNumber}</span>
                    </td>
                    <td className="px-4 py-2">
                      {c.fees.dueNow > 0 ? <Badge tone="warning">{`${rupees(c.fees.dueNow)} due`}</Badge> : <Badge tone="success">{c.fees.hasAccount ? "No due" : "No fees"}</Badge>}
                    </td>
                    <td className="px-4 py-2">
                      {c.sent ? (
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-sm text-foreground">{sentWords(c.sent, rupees)}</span>
                          {!data.everyoneSees && (
                            <button type="button" className={quietButtonClass} aria-label={`Take back ${c.name}`} disabled={busy} onClick={() => sure.ask({ say: `The parents of ${c.name} will no longer see this result in the parent app.`, yes: "Yes, take back", danger: true }, () => takeBackOne(c.id, c.name))}>
                              Take back
                            </button>
                          )}
                        </span>
                      ) : (
                        <span className="flex flex-wrap items-center gap-2 text-sm text-foreground-muted">
                          {c.marksChanged && <Badge tone="warning">Marks changed</Badge>}
                          {data.everyoneSees ? "Seen by the parents" : c.fees.dueNow > 0 ? "Not sent · asked when you send" : "Not sent"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {sure.dialog}
      {asking && <AskSend place={place} label={label} clear={chosen} owing={owing} noPaper={data.noPaper} onClose={() => setAsking(false)} onSent={onClose} />}
    </AppModal>
  );
}

/** The word before the results go: how many children, and those with fees due by name, each with a box that starts blank. */
function AskSend({
  place,
  label,
  clear,
  owing,
  noPaper,
  onClose,
  onSent,
}: {
  place: { examId: string; classId: string; sectionId: string | null };
  label: string;
  /** The children with no due who were ticked in the list. */
  clear: string[];
  owing: ReleaseChild[];
  /** A subject whose paper was never made is not waited for: said here, before it is too late. */
  noPaper?: string[];
  onClose: () => void;
  onSent: () => void;
}) {
  const [send] = useSendToParentsMutation();
  const toast = useToast();
  const [also, setAlso] = useState<ReadonlySet<string>>(new Set());
  const dues = owing.filter((c) => also.has(c.id)).map((c) => c.id);
  const ids = [...clear, ...dues];
  const every = dues.length === owing.length;

  const flip = (id: string) => {
    const next = new Set(also);
    if (!next.delete(id)) next.add(id);
    setAlso(next);
  };
  const sendNow = async () => {
    await send({ ...place, studentIds: ids, allowDues: dues.length > 0 }).unwrap();
    toast.push("success", `${ids.length === 1 ? "1 child is" : `${ids.length} children are`} sent to the parent app.`);
    onSent();
  };

  return (
    <ConfirmModal
      title={`Send results of ${label}?`}
      confirmLabel={ids.length === 0 ? "Send" : `Send ${ids.length}`}
      icon={Smartphone}
      tone="primary"
      problem={ids.length === 0 ? "Tick at least one child to send." : null}
      onClose={onClose}
      onConfirm={sendNow}
    >
      {noPaper && <Notice icon={TriangleAlert}>{noPaperLine(noPaper)}</Notice>}
      <p>
        {ids.length === 0
          ? "No child is chosen yet."
          : `The marks and report card of ${ids.length === 1 ? "1 child" : `${ids.length} children`} will go to their parents' app.`}
      </p>
      {owing.length > 0 && (
        <div role="group" aria-label="Fees due" className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-foreground">{`Fees due: ${owing.length === 1 ? "1 child" : `${owing.length} children`}. Tick to send them too.`}</p>
            {owing.length > 1 && (
              <button type="button" className={quietButtonClass} onClick={() => setAlso(new Set(every ? [] : owing.map((c) => c.id)))}>
                {every ? "Clear all" : "Select all"}
              </button>
            )}
          </div>
          <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border">
            {owing.map((c) => (
              <li key={c.id}>
                <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5">
                  <input type="checkbox" data-not-typed className="size-4 shrink-0 accent-primary" aria-label={`Send ${c.name}`} checked={also.has(c.id)} onChange={() => flip(c.id)} />
                  <span className="min-w-0 flex-1 font-semibold text-foreground">{c.name}<StudentTags id={c.id} /></span>
                  <Badge tone="warning">{`${rupees(c.fees.dueNow)} due`}</Badge>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </ConfirmModal>
  );
}
