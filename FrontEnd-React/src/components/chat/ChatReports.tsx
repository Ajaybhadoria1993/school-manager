import { ArrowLeft } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useActOnChatReportMutation, useGetChatReportsQuery } from "../../redux/api/chatApi";
import type { ChatReport, ChatReportAction, ChatReportPerson } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { chatDay, chatTime } from "../../utils/chat";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";

const when = (iso: string) => `${chatDay(iso)}, ${chatTime(iso)}`;

/** " (Parent of Asha Verma, Class 5A)": no brackets inside the brackets. */
const roleOf = ({ roleLabel }: ChatReportPerson) => ` (${roleLabel.replace(/ \((.+?)\)/g, ", $1")})`;

/** What can be done about a report now, each with what is said once it is done. */
function actionsOf(report: ChatReport): { action: ChatReportAction; label: string; done: string }[] {
  const { who, message, removed, stopped, canStop, doneAt } = report;
  return [
    ...(message
      ? [removed ? ({ action: "restore", label: "Put the message back", done: "The message is back." } as const) : ({ action: "remove", label: "Remove the message", done: "The message is removed for both of them." } as const)]
      : []),
    ...(canStop
      ? [stopped ? ({ action: "allow", label: "Allow their chat", done: `${who.name} can chat again.` } as const) : ({ action: "stop", label: "Stop their chat", done: `${who.name} can now write only to the admin and the principal.` } as const)]
      : []),
    ...(doneAt ? [] : [{ action: "close", label: "Nothing to do", done: "The report is closed." } as const]),
  ];
}

function ReportCard({ report, onOpen }: { report: ChatReport; onOpen: (userId: string) => void }) {
  const { user } = useAuth();
  const [act, { isLoading }] = useActOnChatReportMutation();
  const toast = useToast();

  async function run(action: ChatReportAction, done: string) {
    try {
      await act({ id: report.id, action }).unwrap();
      toast.push("success", done);
    } catch (err) {
      toast.push("error", getApiError(err)?.message ?? "Please try again.", "Not saved");
    }
  }

  const name = (person: ChatReportPerson) =>
    person.userId === user?.id ? (
      <strong>You</strong>
    ) : person.roleLabel ? (
      <>
        <button type="button" onClick={() => onOpen(person.userId)} className="cursor-pointer font-bold text-primary-deep hover:underline">
          {person.name}
        </button>
        <span className="text-foreground-muted">{roleOf(person)}</span>
      </>
    ) : (
      <strong>{person.name}</strong>
    );

  return (
    <li className="space-y-2.5 rounded-2xl border border-border bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge tone={report.doneAt ? "neutral" : "danger"}>{report.reason}</Badge>
        <span className="text-xs text-foreground-muted">{when(report.at)}</span>
      </div>
      <p className="text-sm text-foreground">
        {name(report.by)} reported {report.message && "a message from "}
        {name(report.who)}
      </p>
      {report.message && (
        <blockquote className="rounded-xl border border-border bg-surface-muted px-3.5 py-2.5 text-sm text-foreground">
          <p className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words">{report.message.text}</p>
          <p className="mt-1 text-xs text-foreground-muted">{`Written: ${when(report.message.at)}`}</p>
        </blockquote>
      )}
      {report.note && <p className="whitespace-pre-wrap break-words text-sm text-foreground-secondary">{`They added: ${report.note}`}</p>}
      {report.doneAt && (
        <p className="text-xs font-semibold text-foreground-muted">
          {[`Looked at by ${report.doneBy ?? "the school"}, ${when(report.doneAt)}`, report.removed && "Message removed", report.stopped && "Chat stopped"].filter(Boolean).join(" · ")}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {actionsOf(report).map(({ action, label, done }) => (
          <Button key={action} size="sm" variant="outline" disabled={isLoading} onClick={() => void run(action, done)}>
            {label}
          </Button>
        ))}
      </div>
    </li>
  );
}

/** What was reported in chat, for the admin and the principal: the ones that wait first. A press on a name opens the chat with them. */
export function ChatReports({ onOpen, onBack }: { onOpen: (userId: string) => void; onBack: () => void }) {
  const res = useGetChatReportsQuery();
  const reports = res.data?.data;
  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        <button type="button" onClick={onBack} aria-label="Back to people" className="rounded-lg p-1.5 text-foreground-muted hover:bg-surface-muted lg:hidden">
          <ArrowLeft aria-hidden className="size-5" />
        </button>
        <div className="min-w-0 leading-tight">
          <h2 className="font-bold text-foreground">Reports</h2>
          <p className="text-xs text-foreground-muted">Messages and people somebody reported</p>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto bg-surface-muted p-4">
        {reports ? (
          reports.length === 0 ? (
            <p className="py-10 text-center text-sm text-foreground-muted">Nothing is reported.</p>
          ) : (
            <ul aria-label="Reports" className="mx-auto max-w-2xl space-y-3">
              {reports.map((r) => (
                <ReportCard key={r.id} report={r} onOpen={onOpen} />
              ))}
            </ul>
          )
        ) : res.isError ? (
          <p className="py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the reports."}</p>
        ) : (
          <Skeleton className="h-40 rounded-2xl" />
        )}
      </div>
    </section>
  );
}
