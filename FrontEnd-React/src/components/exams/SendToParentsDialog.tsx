import { useState } from "react";
import { Smartphone } from "lucide-react";
import { useGetReleaseQuery, useSendToParentsMutation, useTakeBackFromParentsMutation } from "../../redux/api/examsApi";
import type { ReleaseSheet } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { RESULT_TABLE } from "../../utils/exams";
import { rupees } from "../../utils/fees";
import { clearOf, owingIn, sentWords, unsentOf } from "../../utils/release";
import { AppModal } from "../ui/AppModal";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";

/**
 * Sending a class's results to the parents' app (2026-12-22, the owner: "by default parent nahi dekh sakta; school dekhe ki fees submit hai, ya kisi bhi condition mein
 * bhej de"). Every child with what is due on their fees; the school picks whom to send. A child with fees due is sent only when the school ticks that it decided so.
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
  const [send, sending] = useSendToParentsMutation();
  const [takeBack, taking] = useTakeBackFromParentsMutation();
  const toast = useToast();
  // The children with no due are ticked to begin with: the usual case is one click.
  const [picked, setPicked] = useState<Set<string>>(() => new Set(clearOf(data.children)));
  const [anyway, setAnyway] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const busy = sending.isLoading || taking.isLoading;
  const owing = owingIn(data.children, picked);
  const open = !data.ready || data.everyoneSees;
  const sentCount = data.children.filter((c) => c.sent).length;
  const toSend = data.children.filter((c) => picked.has(c.id) && !c.sent);

  const choose = (ids: string[]) => {
    setPicked(new Set(ids));
    setAnyway(false);
    setFailed(null);
  };
  const flip = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
    setAnyway(false);
    setFailed(null);
  };
  const problem = (err: unknown, fallback: string) => {
    const e = getApiError(err);
    setFailed(e?.message ?? fallback);
  };

  async function sendNow() {
    setFailed(null);
    try {
      await send({ ...place, studentIds: toSend.map((c) => c.id), allowDues: owing.length > 0 && anyway }).unwrap();
      toast.push("success", `${toSend.length === 1 ? "1 child is" : `${toSend.length} children are`} sent to the parent app.`);
      onClose();
    } catch (err) {
      problem(err, "Could not send. Please try again.");
    }
  }
  async function takeBackOne(id: string, name: string) {
    setFailed(null);
    try {
      await takeBack({ ...place, studentIds: [id] }).unwrap();
      toast.push("success", `${name} is taken back from the parent app.`);
    } catch (err) {
      problem(err, "Could not take back. Please try again.");
    }
  }

  return (
    <AppModal
      title={`Send to parent app · ${label}`}
      icon={Smartphone}
      size="cover"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          {failed && (
            <p role="alert" className="mr-auto text-sm font-semibold text-danger">
              {failed}
            </p>
          )}
          {!failed && owing.length > 0 && (
            <label className="mr-auto flex items-center gap-2 text-sm font-semibold text-foreground">
              <input type="checkbox" className="size-4 accent-primary" checked={anyway} onChange={(e) => setAnyway(e.target.checked)} />
              {`Fees are due for ${owing.length} of the children ticked. I decide to send them anyway.`}
            </label>
          )}
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Close
          </Button>
          <Button onClick={sendNow} loading={sending.isLoading} disabled={open || toSend.length === 0 || (owing.length > 0 && !anyway)}>
            {toSend.length === 0 ? "Send" : `Send ${toSend.length} to parent app`}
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
          {!open && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={() => choose(clearOf(data.children))}>
                Select children with no due
              </Button>
              <Button variant="outline" onClick={() => choose(unsentOf(data.children))}>
                Select everyone not sent
              </Button>
              <Button variant="outline" onClick={() => choose([])}>
                Clear
              </Button>
            </div>
          )}
          <div className="overflow-x-auto rounded-xl border border-border">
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
                      {!c.sent && (
                        <input type="checkbox" className="size-4 accent-primary" aria-label={`Send ${c.name}`} checked={picked.has(c.id)} disabled={open || busy} onChange={() => flip(c.id)} />
                      )}
                    </td>
                    <td className="hidden px-4 py-2 font-semibold text-foreground sm:table-cell">{c.rollNumber ?? "–"}</td>
                    <td className="px-4 py-2">
                      <span className="block font-semibold text-foreground">{c.name}</span>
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
                            <button type="button" className="text-sm font-semibold text-primary hover:underline disabled:opacity-50" aria-label={`Take back ${c.name}`} disabled={busy} onClick={() => takeBackOne(c.id, c.name)}>
                              Take back
                            </button>
                          )}
                        </span>
                      ) : (
                        <span className="text-sm text-foreground-muted">{data.everyoneSees ? "Seen by the parents" : "Not sent"}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </AppModal>
  );
}
