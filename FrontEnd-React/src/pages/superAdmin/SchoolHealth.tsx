import { useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, CreditCard, MessageSquareOff, ServerCrash, Trash2, UserX } from "lucide-react";
import { AppModal, ModalError } from "../../components/ui/AppModal";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { DateBox } from "../../components/ui/DateBox";
import { Field } from "../../components/ui/Field";
import { PageHeader } from "../../components/ui/PageHeader";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, Table, Td, Th, Thead, Tr } from "../../components/ui/Table";
import { useToast } from "../../components/ui/toast-context";
import { useNow } from "../../hooks/useNow";
import { useDeleteLogMutation, useDeleteLogsMutation, useGetLogsQuery, useGetSchoolHealthQuery, useLazyCountLogsQuery } from "../../redux/api/monitoringApi";
import type { HealthWarning, LogFilter, LogKind, SchoolHealthRow, SchoolLogRow } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { formatDate } from "../../utils/helpers";
import { timeAgo } from "../../utils/status";

const KIND: Record<LogKind, { label: string; tone: "danger" | "warning" | "info" | "neutral" }> = {
  error: { label: "Server error", tone: "danger" },
  message: { label: "Message not sent", tone: "warning" },
  payment: { label: "Payment", tone: "danger" },
  activity: { label: "Unusual activity", tone: "info" },
};

const KIND_OPTIONS = [
  { value: "", label: "All kinds" },
  { value: "error", label: "Server errors" },
  { value: "message", label: "Messages not sent" },
  { value: "payment", label: "Payments" },
  { value: "activity", label: "Unusual activity" },
];

/** A warning about a school, as a badge. */
function warningBadge(w: HealthWarning): { tone: "danger" | "warning" | "info" | "neutral"; label: string } {
  switch (w.code) {
    case "suspended":
      return { tone: "neutral", label: "Suspended" };
    case "noLogin":
      return { tone: "warning", label: w.days === null ? "Nobody has signed in yet" : `No sign-in for ${w.days} days` };
    case "subscriptionDue":
      return { tone: "danger", label: `Subscription ended ${formatDate(w.since)}` };
    case "newStudentsUnpaid":
      return { tone: w.overdue ? "danger" : "warning", label: `${w.students} new students unpaid${w.overdue ? ", overdue" : ""}` };
    case "wrongPasswords":
      return { tone: "danger", label: `${w.count} wrong passwords on one account today` };
  }
}

/**
 * The super admin's School health (docs/school-health.md): for every school its students (active, inactive, this session, the last one added),
 * teachers and staff, who signed in, what is worth a look, and the failures kept for it, which the super admin deletes by hand.
 */
export default function SchoolHealth() {
  const { data, isError } = useGetSchoolHealthQuery();
  const health = data?.data;
  const [filter, setFilter] = useState<LogFilter>({});
  const [details, setDetails] = useState<SchoolHealthRow | null>(null);

  const showLogs = (schoolId: string) => {
    setFilter({ schoolId });
    document.getElementById("school-logs")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="space-y-5">
      <PageHeader title="School health" />
      {isError && <ModalError message="Could not load the schools." />}
      {!health && !isError && <Skeleton className="h-40 w-full" />}
      {health && (
        <>
          <p className="text-sm text-foreground-muted">Counts of the last {health.days} days. Schools that need a look come first.</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Total icon={AlertTriangle} label="Schools that need a look" value={`${health.totals.needLook} of ${health.totals.schools}`} danger={health.totals.needLook > 0} />
            <Total icon={ServerCrash} label="Server errors" value={String(health.totals.error)} danger={health.totals.error > 0} />
            <Total icon={MessageSquareOff} label="Messages not sent" value={String(health.totals.message)} danger={health.totals.message > 0} />
            <Total icon={CreditCard} label="Payment problems" value={String(health.totals.payment)} danger={health.totals.payment > 0} />
            <Total icon={UserX} label="Unusual activity" value={String(health.totals.activity)} danger={false} />
          </div>
          {health.totals.platform > 0 && (
            <p className="text-sm text-foreground-muted">
              {health.totals.platform} {health.totals.platform === 1 ? "failure is" : "failures are"} about no one school (the server, or a job for every school): choose "Not about a school" in the logs below.
            </p>
          )}
          <Schools rows={health.schools} onDetails={setDetails} onLogs={showLogs} />
        </>
      )}
      <Logs filter={filter} onFilter={setFilter} schools={health?.schools ?? []} />
      {details && <DetailsDialog school={details} onClose={() => setDetails(null)} />}
    </div>
  );
}

function Total({ icon: Icon, label, value, danger }: { icon: typeof Activity; label: string; value: string; danger: boolean }) {
  return (
    <Card className="flex items-center gap-3 p-4">
      <span className={danger ? "grid size-10 place-items-center rounded-lg bg-danger-soft text-danger" : "grid size-10 place-items-center rounded-lg bg-primary-soft text-primary"}>
        <Icon className="size-5" aria-hidden />
      </span>
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-foreground-muted">{label}</p>
        <p className="text-xl font-bold text-foreground">{value}</p>
      </div>
    </Card>
  );
}

function Schools({ rows, onDetails, onLogs }: { rows: SchoolHealthRow[]; onDetails: (row: SchoolHealthRow) => void; onLogs: (schoolId: string) => void }) {
  const now = useNow(rows);
  if (rows.length === 0) {
    return (
      <Card>
        <EmptyState title="No approved school yet" />
      </Card>
    );
  }
  return (
    <Table>
      <Thead>
        <tr>
          <Th>School</Th>
          <Th>Students</Th>
          <Th>This session</Th>
          <Th>Last student added</Th>
          <Th>Teachers</Th>
          <Th>Staff</Th>
          <Th>Last sign-in</Th>
          <Th>Failures</Th>
          <Th>
            <span className="sr-only">Actions</span>
          </Th>
        </tr>
      </Thead>
      <tbody>
        {rows.map((row) => (
          <Tr key={row.id}>
            <Td>
              <p className="font-semibold text-foreground">{row.name}</p>
              {row.warnings.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {row.warnings.map((w) => {
                    const badge = warningBadge(w);
                    return (
                      <Badge key={w.code} tone={badge.tone}>
                        {badge.label}
                      </Badge>
                    );
                  })}
                </div>
              )}
            </Td>
            <Td>
              <p className="font-semibold text-foreground">{row.students} active</p>
              <p className="text-xs text-foreground-muted">{row.inactiveStudents} inactive</p>
            </Td>
            <Td>
              {row.currentSession ? (
                <>
                  <p className="font-semibold text-foreground">
                    {row.currentSession.name}: {row.currentSession.students}
                  </p>
                  <p className="text-xs text-foreground-muted">{row.currentSession.admitted} new this session</p>
                </>
              ) : (
                "-"
              )}
            </Td>
            <Td>{row.lastStudentAddedAt ? <span title={formatDate(row.lastStudentAddedAt)}>{timeAgo(row.lastStudentAddedAt, now)}</span> : "-"}</Td>
            <Td>{row.teachers}</Td>
            <Td>{row.staff}</Td>
            <Td>
              {row.lastSignIn ? <span title={formatDate(row.lastSignIn)}>{timeAgo(row.lastSignIn, now)}</span> : "Never"}
              <p className="text-xs text-foreground-muted">{row.activeUsers} {row.activeUsers === 1 ? "person" : "people"} in 7 days</p>
            </Td>
            <Td>
              <div className="flex flex-wrap gap-1">
                {(["error", "message", "payment", "activity"] as const).map((kind) =>
                  row.logs[kind] > 0 ? (
                    <Badge key={kind} tone={KIND[kind].tone}>
                      {row.logs[kind]} {KIND[kind].label.toLowerCase()}
                    </Badge>
                  ) : null
                )}
                {Object.values(row.logs).every((n) => n === 0) && <span className="text-xs text-foreground-muted">None</span>}
              </div>
            </Td>
            <Td className="text-right">
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => onDetails(row)} aria-label={`Sessions of ${row.name}`}>
                  Sessions
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => onLogs(row.id)} aria-label={`Logs of ${row.name}`}>
                  Logs
                </Button>
              </div>
            </Td>
          </Tr>
        ))}
      </tbody>
    </Table>
  );
}

/** A school's students by session: how many, how many active, and how many came in that session (not promoted). */
function DetailsDialog({ school, onClose }: { school: SchoolHealthRow; onClose: () => void }) {
  return (
    <AppModal title={school.name} icon={Activity} size="md" onClose={onClose} footer={<Button type="button" onClick={onClose}>Close</Button>}>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <Figure label="Active students" value={String(school.students)} />
        <Figure label="Inactive students" value={String(school.inactiveStudents)} />
        <Figure label="Teachers" value={String(school.teachers)} />
        <Figure label="Staff" value={String(school.staff)} />
      </dl>
      <p className="text-sm text-foreground-muted">Last student added: {school.lastStudentAddedAt ? formatDate(school.lastStudentAddedAt) : "none yet"}</p>
      {school.sessions.length === 0 ? (
        <p className="text-sm text-foreground-muted">No session yet.</p>
      ) : (
        <Table>
          <Thead>
            <tr>
              <Th>Session</Th>
              <Th>Students</Th>
              <Th>Active</Th>
              <Th>New in it</Th>
            </tr>
          </Thead>
          <tbody>
            {school.sessions.map((s) => (
              <Tr key={s.name}>
                <Td>
                  <span className="font-semibold">{s.name}</span> {s.status === "active" && <Badge tone="success">Current</Badge>}
                </Td>
                <Td>{s.students}</Td>
                <Td>{s.active}</Td>
                <Td>{s.admitted}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      <p className="text-xs text-foreground-muted">"New in it": admitted in that session, not moved up from the session before.</p>
    </AppModal>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-foreground-muted">{label}</dt>
      <dd className="text-lg font-bold text-foreground">{value}</dd>
    </div>
  );
}

/** The kept failures, latest first, with filters; the super admin deletes them by hand (all that the filter takes, or one). */
function Logs({ filter, onFilter, schools }: { filter: LogFilter; onFilter: (f: LogFilter) => void; schools: SchoolHealthRow[] }) {
  const [page, setPage] = useState(1);
  const { data, isError, isFetching } = useGetLogsQuery({ ...filter, page });
  const logs = data?.data;
  const [asking, setAsking] = useState(false);
  const [deletingOne, setDeletingOne] = useState<SchoolLogRow | null>(null);
  const now = useNow(logs);

  const schoolOptions = useMemo(
    () => [{ value: "", label: "All schools" }, { value: "platform", label: "Not about a school" }, ...schools.map((s) => ({ value: s.id, label: s.name }))],
    [schools]
  );
  const change = (next: LogFilter) => {
    setPage(1);
    onFilter(next);
  };
  const filtered = Object.values(filter).some(Boolean);
  const badDays = !!filter.from && !!filter.to && filter.from > filter.to;

  return (
    <section id="school-logs" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-base font-semibold text-foreground">Logs</h2>
        <Button type="button" variant="outline" className="text-danger" onClick={() => setAsking(true)} disabled={!logs || logs.total === 0 || badDays}>
          <Trash2 className="size-4" aria-hidden /> Delete {filtered ? "these logs" : "all logs"}
        </Button>
      </div>
      <Card className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
        <Field id="log-school" label="School" hint="One school, or failures about no school">
          <Select id="log-school" options={schoolOptions} value={filter.schoolId ?? ""} onChange={(v) => change({ ...filter, schoolId: v || undefined })} />
        </Field>
        <Field id="log-kind" label="Kind" hint="Server errors, messages, payments or unusual activity">
          <Select id="log-kind" options={KIND_OPTIONS} value={filter.kind ?? ""} onChange={(v) => change({ ...filter, kind: (v || undefined) as LogKind | undefined })} />
        </Field>
        <Field id="log-from" label="From" hint="The first day to show">
          <DateBox id="log-from" label="From" value={filter.from ?? ""} max={filter.to} onChange={(v) => change({ ...filter, from: v || undefined })} />
        </Field>
        <Field id="log-to" label="To" hint="The last day to show" error={badDays ? "The first day must be on or before the last day" : undefined}>
          <DateBox id="log-to" label="To" value={filter.to ?? ""} min={filter.from} onChange={(v) => change({ ...filter, to: v || undefined })} invalid={badDays} />
        </Field>
      </Card>
      {isError && <ModalError message="Could not load the logs." />}
      {!logs && !isError && <Skeleton className="h-24 w-full" />}
      {logs && logs.items.length === 0 && (
        <Card>
          <EmptyState title={filtered ? "No logs for this filter" : "No logs. Nothing has failed."} />
        </Card>
      )}
      {logs && logs.items.length > 0 && (
        <>
          <Table>
            <Thead>
              <tr>
                <Th>Last seen</Th>
                <Th>School</Th>
                <Th>Kind</Th>
                <Th>What happened</Th>
                <Th>Times</Th>
                <Th>
                  <span className="sr-only">Delete</span>
                </Th>
              </tr>
            </Thead>
            <tbody>
              {logs.items.map((log) => (
                <Tr key={log.id}>
                  <Td>
                    <span title={new Date(log.lastAt).toLocaleString("en-IN")}>{timeAgo(log.lastAt, now)}</span>
                    <p className="text-xs text-foreground-muted">{formatDate(log.day)}</p>
                  </Td>
                  <Td>{log.school ?? <span className="text-foreground-muted">Not about a school</span>}</Td>
                  <Td>
                    <Badge tone={KIND[log.kind].tone}>{KIND[log.kind].label}</Badge>
                    <p className="mt-1 text-xs text-foreground-muted">{log.source}</p>
                  </Td>
                  <Td>
                    <p className="break-words font-medium text-foreground">{log.message}</p>
                    {log.detail && <p className="break-words text-xs text-foreground-muted">{log.detail}</p>}
                  </Td>
                  <Td>{log.count}</Td>
                  <Td className="text-right">
                    <Button type="button" size="sm" variant="outline" aria-label="Delete this log" onClick={() => setDeletingOne(log)}>
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <div className="flex items-center justify-between gap-3 text-sm text-foreground-muted">
            <span>
              {logs.total} {logs.total === 1 ? "log" : "logs"}
            </span>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" disabled={page === 1 || isFetching} onClick={() => setPage((p) => p - 1)}>
                Newer
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={!logs.hasMore || isFetching} onClick={() => setPage((p) => p + 1)}>
                Older
              </Button>
            </div>
          </div>
        </>
      )}
      {asking && <DeleteManyDialog filter={filter} schools={schools} onClose={() => setAsking(false)} onDone={() => setPage(1)} />}
      {deletingOne && <DeleteOneDialog log={deletingOne} onClose={() => setDeletingOne(null)} />}
    </section>
  );
}

/** What the filter takes, in words: "Payments of Holy Buds School from 01 Dec 2026 to 25 Dec 2026". */
function filterWords(filter: LogFilter, schools: SchoolHealthRow[]): string {
  const kind = filter.kind ? KIND_OPTIONS.find((k) => k.value === filter.kind)?.label : "All kinds of logs";
  const school = filter.schoolId === "platform" ? "not about a school" : filter.schoolId ? `of ${schools.find((s) => s.id === filter.schoolId)?.name ?? "that school"}` : "of every school";
  const days = filter.from && filter.to ? ` from ${formatDate(filter.from)} to ${formatDate(filter.to)}` : filter.from ? ` from ${formatDate(filter.from)}` : filter.to ? ` till ${formatDate(filter.to)}` : ", every day";
  return `${kind} ${school}${days}`;
}

/** Deleting all the filter takes: it says how many (asked again now, not the count on the page) and that it cannot be undone. */
function DeleteManyDialog({ filter, schools, onClose, onDone }: { filter: LogFilter; schools: SchoolHealthRow[]; onClose: () => void; onDone: () => void }) {
  const [count, counted] = useLazyCountLogsQuery();
  const [remove, removing] = useDeleteLogsMutation();
  const [failed, setFailed] = useState<string | null>(null);
  const { push } = useToast();
  // Counted again when the window opens: the page's number may be older.
  useEffect(() => {
    void count(filter);
  }, [count, filter]);
  const n = counted.data?.data.count;

  const go = () =>
    remove(filter)
      .unwrap()
      .then(
        (res) => {
          push("success", res.message ?? "Logs deleted");
          onDone();
          onClose();
        },
        (err) => setFailed(getApiError(err)?.message ?? "Could not delete the logs.")
      );

  return (
    <AppModal
      title="Delete logs for good"
      icon={Trash2}
      tone="danger"
      size="sm"
      busy={removing.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={removing.isLoading}>
            Cancel
          </Button>
          <Button type="button" variant="danger" onClick={go} loading={removing.isLoading} disabled={!n}>
            {n === undefined ? "Delete" : `Delete ${n} ${n === 1 ? "log" : "logs"}`}
          </Button>
        </>
      }
    >
      <p className="text-sm font-semibold text-foreground">{filterWords(filter, schools)}</p>
      <p className="text-sm text-foreground">
        {n === undefined ? "Counting..." : n === 0 ? "There is nothing to delete." : `${n} ${n === 1 ? "log is" : "logs are"} deleted for good. This cannot be undone.`}
      </p>
      <ModalError message={failed ?? (counted.isError ? "Could not count the logs." : null)} />
    </AppModal>
  );
}

function DeleteOneDialog({ log, onClose }: { log: SchoolLogRow; onClose: () => void }) {
  const [remove, removing] = useDeleteLogMutation();
  const [failed, setFailed] = useState<string | null>(null);
  const go = () =>
    remove(log.id)
      .unwrap()
      .then(onClose, (err) => setFailed(getApiError(err)?.message ?? "Could not delete the log."));
  return (
    <AppModal
      title="Delete this log for good"
      icon={Trash2}
      tone="danger"
      size="sm"
      busy={removing.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={removing.isLoading}>
            Cancel
          </Button>
          <Button type="button" variant="danger" onClick={go} loading={removing.isLoading}>
            Delete
          </Button>
        </>
      }
    >
      <p className="text-sm font-semibold text-foreground">{log.message}</p>
      <p className="text-sm text-foreground-muted">
        {log.school ?? "Not about a school"}, {formatDate(log.day)}, {log.count} {log.count === 1 ? "time" : "times"}. This cannot be undone.
      </p>
      <ModalError message={failed} />
    </AppModal>
  );
}
