import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { FileText, KeyRound, Pencil, Plus, Search, Send, UserCog, RefreshCw } from "lucide-react";
import { STAFF_ROLES, staffRoleLabel } from "../../constants/staffMembers";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useGetStaffMembersQuery, useGiveStaffLoginMutation, useResetStaffLoginMutation } from "../../redux/api/staffApi";
import type { StaffMember, StaffMemberQuery, StaffMemberStatus } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { formatMobile } from "../../utils/students";
import { DocumentList } from "../../components/documents/DocumentList";
import { AppModal } from "../../components/ui/AppModal";
import { GiveLoginDialog } from "../../components/logins/GiveLoginDialog";
import { LOGIN_ACTION_LABELS, canResetLogin, emailLocked, loginActionOf } from "../../utils/loginAccess";
import { useAuth } from "../../hooks/useAuth";
import { canOnSchool } from "../../utils/permissions";
import { LoginStatusBadge } from "../../components/logins/LoginStatusBadge";
import { StudentAvatar } from "../../components/students/StudentAvatar";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { useCan } from "../../hooks/useCan";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { PageTabs } from "../../components/ui/PageTabs";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";

const ALL_ROLES = "all";
/** "invited" is a person added before 2026-11-08 who has no login: the tab is there only while somebody is. */
const TABS: { value: StaffMemberStatus | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "invited", label: "No login" },
  { value: "inactive", label: "Inactive" },
];
const PILL: Record<StaffMemberStatus, { tone: "success" | "warning" | "neutral"; label: string }> = {
  active: { tone: "success", label: "Active" },
  invited: { tone: "warning", label: "No login" },
  inactive: { tone: "neutral", label: "Inactive" },
};
const primaryLink =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-[0_4px_10px_-2px_rgb(37_99_235/0.4)] transition-all duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";
const TH = "whitespace-nowrap px-4 py-3 text-left text-[13.5px] font-semibold text-foreground";

/**
 * Staff (`/staff`, the menu's Staff): the people who work for the school without teaching, each with a role (Principal, Accountant,
 * Receptionist, Management...). The school adds a person with their details and a role (Add staff), with login access when it ticks it
 * (2026-11-26: their email is the login, with an emailed invitation to choose a password; the school makes no username or password). Here:
 * everyone, by status (Active, Inactive; No login only while a person from before 2026-11-08 is left) with the count of each, a role and a
 * search (one request each, answered by the server), each login's state (No login, Pending, Active, Closed), and for each person what can
 * be done: open them (click the row or the name: their page has every detail, Save changes, and Make inactive / Make active), Give login access /
 * Resend invitation / Send password link (and, for the school admin, Reset login: another email for a login whose password is set). Nobody is ever
 * removed from here (2026-12-09, owner: staff are never removed): a person who leaves is made inactive, on their own page. Every action ends in a window
 * that says what happened.
 */
export default function StaffDirectoryPage() {
  // A year that is over is only looked at: no adding, changing, logins or making inactive (the server refuses them too).
  const readOnly = useReadOnlyYear();
  const can = useCan();
  const mayAdd = can("staff.add");
  const mayChange = can("staff.edit");
  const [status, setStatus] = useState<StaffMemberStatus | "all">("all");
  const [role, setRole] = useState(ALL_ROLES);
  const [search, setSearch] = useState("");
  const typed = useDebouncedValue(search.trim(), 300);
  const query: StaffMemberQuery = { status, ...(role !== ALL_ROLES ? { role: role as StaffMemberQuery["role"] } : {}), ...(typed ? { search: typed } : {}) };
  const res = useGetStaffMembersQuery(query);
  const [giveLogin] = useGiveStaffLoginMutation();
  const [resetLogin] = useResetStaffLoginMutation();
  const { user } = useAuth();
  const mayReset = canOnSchool(user, "logins.reset");
  const navigate = useNavigate();
  const [loginOf, setLoginOf] = useState<StaffMember | null>(null);
  const [resetOf, setResetOf] = useState<StaffMember | null>(null);

  const items = res.data?.data.items ?? [];
  // Whose documents are open is in the address, so the bell's "uploaded their document" opens them.
  const [params, setParams] = useSearchParams();
  const documentsOf = items.find((m) => m.id === params.get("documents"));
  const mayGiveFiles = mayAdd || mayChange;
  const counts = res.data?.data.counts;
  const total = counts ? counts.active + counts.invited + counts.inactive : null;
  const filtered = status !== "all" || role !== ALL_ROLES || typed !== "";
  // The No login tab is for the few added before logins were made with the person: it is there while there are any (or it is the one open).
  const tabs = TABS.filter((t) => t.value !== "invited" || (counts?.invited ?? 0) > 0 || status === "invited");

  const add = (
    <Link to="/staff/new" className={primaryLink}>
      <Plus className="size-4" aria-hidden />
      Add staff
    </Link>
  );

  return (
    <div className="space-y-6">
      <StudentFormHeader title="Staff" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} actions={readOnly || !mayAdd ? undefined : add} />

      <PageTabs
        label="Which staff to show"
        tabs={tabs.map((t) => ({ id: t.value, label: t.label, count: counts ? (t.value === "all" ? total ?? 0 : counts[t.value]) : 0 }))}
        value={status}
        onChange={setStatus}
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-44">
          <span id="staff-role-filter-label" className="sr-only">
            Role
          </span>
          <Select id="staff-role-filter" value={role} options={[{ value: ALL_ROLES, label: "All roles" }, ...STAFF_ROLES.map((r) => ({ value: r.key, label: r.label }))]} onChange={setRole} />
        </div>
        <div className="relative min-w-56 flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground-muted" aria-hidden />
          <Input aria-label="Search staff" placeholder="Search by name, email or mobile" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      {res.isLoading ? (
        <Skeleton className="h-48 rounded-2xl" />
      ) : res.error && !res.data ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the staff."}</p>
          <Button variant="outline" onClick={() => res.refetch()}>
            Try again
          </Button>
        </Card>
      ) : items.length === 0 ? (
        filtered ? (
          <p className="rounded-2xl border border-border bg-surface px-4 py-10 text-center text-sm text-foreground-muted">No staff matches.</p>
        ) : (
          <StudentsNotice icon={UserCog} tone="primary" title="No staff yet" actions={readOnly || !mayAdd ? undefined : add}>
            <p>Add the people who work for your school without teaching, such as a receptionist or the management.</p>
          </StudentsNotice>
        )
      ) : (
        <Card className="relative overflow-x-auto">
          <table aria-label="Staff" className="w-full min-w-[60rem] border-collapse text-sm">
            <thead className="border-b border-border bg-background">
              <tr>
                <th scope="col" className={TH}>
                  Name
                </th>
                <th scope="col" className={TH}>
                  Role
                </th>
                <th scope="col" className={TH}>
                  Mobile
                </th>
                <th scope="col" className={TH}>
                  Status
                </th>
                <th scope="col" className={TH}>
                  Login
                </th>
                <th scope="col" className={TH}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((m) => (
                <tr
                  key={m.id}
                  className={cn("border-t border-surface-muted align-middle first:border-t-0", mayChange && "cursor-pointer hover:bg-surface-muted/50")}
                  // A click on the row opens the person; a click on a link or a button in it does what that says.
                  onClick={mayChange ? (e) => !(e.target as HTMLElement).closest("a, button") && navigate(`/staff/${m.id}/edit`) : undefined}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <StudentAvatar name={m.name} seed={m.id} size="sm" className={cn(m.status === "inactive" && "opacity-60 grayscale")} />
                      <div className="min-w-0">
                        {mayChange ? (
                          <Link to={`/staff/${m.id}/edit`} className="block truncate font-bold text-foreground hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
                            {m.name}
                          </Link>
                        ) : (
                          <span className="block truncate font-bold text-foreground">{m.name}</span>
                        )}
                        {m.login && (
                          <span className="flex items-center gap-1 text-xs text-foreground-muted">
                            <KeyRound className="size-3" aria-hidden />
                            <span className={cn("truncate", !m.login.email && "font-mono")}>{m.login.email ?? m.login.username}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="primary">{m.postNumber ? `${staffRoleLabel(m.role, m.roleOther)} ${m.postNumber.n} of ${m.postNumber.of}` : staffRoleLabel(m.role, m.roleOther)}</Badge>
                      {m.alsoTeacher && <Badge tone="success">Teaches</Badge>}
                    </div>
                    {m.designation && <span className="mt-0.5 block text-xs text-foreground-muted">{m.designation}</span>}
                  </td>
                  <td className="px-4 py-3 text-foreground-muted">{m.mobile ? formatMobile(m.mobile) : "—"}</td>
                  <td className="px-4 py-3">
                    <Badge tone={PILL[m.status].tone} className="gap-1.5 whitespace-nowrap">
                      <span aria-hidden className="size-1.5 rounded-full bg-current" />
                      {PILL[m.status].label}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <LoginStatusBadge login={m.login} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <Button variant="outline" size="sm" aria-label={`Documents of ${m.name}`} onClick={() => setParams({ documents: m.id })}>
                      <FileText className="size-4" aria-hidden />
                      Documents
                    </Button>
                    <div hidden={!mayChange} className={readOnly ? "hidden" : "contents"}>
                      <Link
                        to={`/staff/${m.id}/edit`}
                        aria-label={`Change ${m.name}`}
                        className="inline-flex h-9 items-center justify-center rounded-lg px-2.5 text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
                      >
                        <Pencil className="size-4" aria-hidden />
                      </Link>
                      {m.status !== "inactive" && (
                        <Button variant="outline" size="sm" aria-label={`${LOGIN_ACTION_LABELS[loginActionOf(m.login)]}: ${m.name}`} onClick={() => setLoginOf(m)}>
                          <Send className="size-4" aria-hidden />
                          {LOGIN_ACTION_LABELS[loginActionOf(m.login)]}
                        </Button>
                      )}
                    </div>
                    {mayReset && !readOnly && m.status !== "inactive" && canResetLogin(m.login) && (
                      <Button variant="outline" size="sm" aria-label={`${LOGIN_ACTION_LABELS.restart}: ${m.name}`} onClick={() => setResetOf(m)}>
                        <RefreshCw className="size-4" aria-hidden />
                        {LOGIN_ACTION_LABELS.restart}
                      </Button>
                    )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {loginOf && (
        <GiveLoginDialog
          name={loginOf.name}
          email={loginOf.login?.email ?? loginOf.email}
          action={loginActionOf(loginOf.login)}
          locked={emailLocked(loginOf.login)}
          send={async (email) => (await giveLogin({ id: loginOf.id, email }).unwrap()).data.invite}
          onClose={() => setLoginOf(null)}
        />
      )}
      {resetOf && (
        <GiveLoginDialog name={resetOf.name} email={null} action="restart" send={async (email) => (await resetLogin({ id: resetOf.id, email }).unwrap()).data.invite} onClose={() => setResetOf(null)} />
      )}
      {documentsOf && (
        <AppModal title={`Documents of ${documentsOf.name}`} icon={FileText} size="lg" onClose={() => setParams({}, { replace: true })}>
          <DocumentList base={`/staff/members/${documentsOf.id}/documents`} personName={documentsOf.name} mayChange={mayGiveFiles && !readOnly} mayRemove={mayChange && !readOnly} mayOpenFiles={mayGiveFiles} />
        </AppModal>
      )}
    </div>
  );
}
