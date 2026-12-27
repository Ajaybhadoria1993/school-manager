import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { FilterX, KeyRound, Mail, Pencil, Phone, Plus, Search, SearchX, UserCog, UserRoundCheck, UserRoundMinus, UsersRound } from "lucide-react";
import { STAFF_ROLES, staffRoleLabel } from "../../constants/staffMembers";
import { STUDENT_PAGE_SIZES } from "../../constants/students";
import { useCan } from "../../hooks/useCan";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useGetStaffMembersQuery } from "../../redux/api/staffApi";
import type { StaffMember, StaffMemberQuery, StaffMemberStatus } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { formatMobile } from "../../utils/students";
import { StatTile } from "../../components/dashboard/school/StatTile";
import { cameFrom } from "../../components/layout/nav-config";
import { LoginStatusBadge } from "../../components/logins/LoginStatusBadge";
import { PersonFace } from "../../components/teachers/AdultAvatar";
import { ManageFieldsLink } from "../../components/students/export/ManageFieldsLink";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentPager } from "../../components/students/StudentPager";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { CHIP } from "../../components/teachers/ChipLine";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { FilterBar, FilterSearch, FilterSelect } from "../../components/ui/FilterBar";
import { Input } from "../../components/ui/Input";
import { PageTabs, type PageTab } from "../../components/ui/PageTabs";
import { Skeleton } from "../../components/ui/Skeleton";
import { TabPanel } from "../../components/ui/TabPanel";

const TH = "whitespace-nowrap px-4 py-3 text-left text-[13.5px] font-semibold text-foreground";
const iconLink =
  "inline-flex size-9 items-center justify-center rounded-lg border border-border bg-surface text-foreground-muted shadow-sm transition-all duration-150 hover:border-primary/30 hover:bg-primary-soft hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";
const primaryLink =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-[0_4px_10px_-2px_rgb(37_99_235/0.4)] transition-all duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";

/** "invited" is a person added before 2026-11-08 who has no login: its tab is there only while somebody is. */
const TAB_LABELS: Record<StaffMemberStatus, string> = { active: "Active staff", invited: "No login", inactive: "Inactive" };

/**
 * One person: who they are, how to reach them, their role, designation, joining date, their login and one pencil. The columns give way as
 * the screen narrows. The row opens their page, which has everything else.
 */
function StaffRow({ member: m, mayEdit }: { member: StaffMember; mayEdit: boolean }) {
  const navigate = useNavigate();
  const inactive = m.status === "inactive";
  const role = staffRoleLabel(m.role, m.roleOther);
  const named = m.postNumber ? `${role} ${m.postNumber.n} of ${m.postNumber.of}` : role;
  // The tab a person was opened from, to go back to.
  const listState = cameFrom(m.status === "active" ? "/staff" : `/staff?status=${m.status}`, TAB_LABELS[m.status]);
  return (
    <tr
      onClick={(e) => {
        // The name and the pencil are links: let them do their own work instead of going twice.
        if (!(e.target as HTMLElement).closest("a, button")) navigate(`/staff/${m.id}`, { state: listState });
      }}
      className="group cursor-pointer border-t border-surface-muted transition-colors first:border-t-0 hover:bg-background"
    >
      <td className="px-4 py-3 align-middle">
        <div className="flex items-center gap-3">
          <PersonFace gender={m.gender} photo={m.photo} name={m.name} size="md" className={cn("transition-transform duration-200 group-hover:scale-105", inactive && "opacity-60 grayscale")} />
          <div className="min-w-0 max-w-[13rem] sm:max-w-[18rem]">
            <Link to={`/staff/${m.id}`} state={listState} className="block truncate font-bold text-foreground hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
              {m.name}
            </Link>
            {m.employeeCode && <span className="block truncate text-xs text-foreground-muted">{m.employeeCode}</span>}
            {m.mobile && <span className="block text-xs text-foreground-muted xl:hidden">{formatMobile(m.mobile)}</span>}
            {inactive && (
              <span className="mt-1 block">
                <Badge tone="neutral" className="gap-1.5">
                  <span aria-hidden className="size-1.5 rounded-full bg-current" />
                  Inactive
                </Badge>
              </span>
            )}
          </div>
        </div>
      </td>
      <td className="hidden px-4 py-3 align-middle xl:table-cell">
        {m.mobile || m.email ? (
          <span className="block min-w-0">
            {m.mobile && (
              <span className="flex items-center gap-2 whitespace-nowrap font-semibold text-foreground">
                <Phone className="size-3.5 shrink-0 text-foreground-muted" aria-hidden />
                {formatMobile(m.mobile)}
              </span>
            )}
            {m.email && (
              <span title={m.email} className="mt-0.5 flex items-center gap-2 text-xs text-foreground-muted">
                <Mail className="size-3.5 shrink-0" aria-hidden />
                <span className="max-w-[15rem] truncate">{m.email}</span>
              </span>
            )}
          </span>
        ) : (
          <span className="text-foreground-muted">—</span>
        )}
      </td>
      <td className="px-4 py-3 align-middle">
        <div className="flex h-[3.75rem] flex-wrap content-center items-center gap-2">
          <span className={cn(CHIP, "bg-primary-soft font-semibold text-primary-deep")}>{named}</span>
          {m.alsoTeacher && <span className={cn(CHIP, "border border-success-line bg-success-soft text-success")}>Teaches</span>}
        </div>
      </td>
      <td className="hidden px-4 py-3 align-middle lg:table-cell">
        {m.designation ? <span className="text-foreground">{m.designation}</span> : <span className="text-foreground-muted">—</span>}
      </td>
      <td className="hidden whitespace-nowrap px-4 py-3 align-middle lg:table-cell">
        {m.joiningDate ? <span className="text-foreground">{formatDay(m.joiningDate)}</span> : <span className="text-foreground-muted">—</span>}
      </td>
      <td className="hidden px-4 py-3 align-middle md:table-cell">
        <LoginStatusBadge login={m.login} />
      </td>
      <td className="hidden w-14 py-3 pl-2 pr-4 text-right align-middle sm:table-cell">
        {mayEdit && !inactive && (
          <Link to={`/staff/${m.id}/edit`} aria-label={`Edit ${m.name}`} title="Change staff" className={iconLink}>
            <Pencil className="size-4" aria-hidden />
          </Link>
        )}
      </td>
    </tr>
  );
}

/**
 * Staff (`/staff`, the menu's Staff): the people who work for the school without teaching, laid out like Teachers (2026-12-21): the title
 * with Add staff, four numbers of the school, the Active staff and Inactive tabs, the search with Role, and the table (a row opens the
 * person's page, StaffDetail, which has their documents, login, Change and Make inactive / Make active). The tab, the search and the role
 * are questions to the server, kept in the address. Nobody is ever removed (2026-12-09): a person who leaves is made inactive.
 */
export default function StaffDirectoryPage() {
  const [params] = useSearchParams();
  // An older notification's link to someone's documents: they are on the person's page now.
  const documentsOf = params.get("documents");
  return documentsOf ? <Navigate to={`/staff/${documentsOf}`} replace /> : <StaffList />;
}

function StaffList() {
  // A year that is over is only looked at: no adding or changing (the server refuses them too).
  const readOnly = useReadOnlyYear();
  const can = useCan();
  const [params, setParams] = useSearchParams();
  const asked = params.get("status");
  const status: StaffMemberStatus = asked === "inactive" || asked === "invited" ? asked : "active";
  const q = params.get("q") ?? "";
  const role = params.get("role") ?? "";
  const page = Number(params.get("page")) || 1;
  const limit = STUDENT_PAGE_SIZES.find((n) => String(n) === params.get("rows")) ?? STUDENT_PAGE_SIZES[0];

  // Their photos beside the names (2026-12-27), only on this page.
  const query: StaffMemberQuery = { status, photos: "1", ...(role ? { role } : {}), ...(q.trim() ? { search: q.trim() } : {}) };
  const res = useGetStaffMembersQuery(query);
  const counts = res.data?.data.counts;
  const summary = res.data?.data.summary;

  // The search box waits until typing stops (300 ms), so a burst of typing is one request; Back shows what the address says.
  const [text, setText] = useState(q);
  const typing = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!typing.current) setText(q);
  }, [q]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function change(patch: Record<string, string>) {
    const next = new URLSearchParams(params);
    // Anything else that changes starts again at the first page.
    if (!("page" in patch)) next.delete("page");
    for (const [key, value] of Object.entries(patch)) {
      if (value === "" || (key === "status" && value === "active")) next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace: true });
  }
  // The search's timer goes off later: it calls the newest `change`, so a dropdown picked meanwhile stays.
  const latestChange = useRef(change);
  useEffect(() => {
    latestChange.current = change;
  });

  const items = res.data?.data.items ?? [];
  // The server sends the whole (filtered) list; the screen cuts it into pages.
  const totalPages = Math.max(1, Math.ceil(items.length / limit));
  const current = Math.min(Math.max(1, page), totalPages);
  const shown = items.slice((current - 1) * limit, current * limit);
  const searching = role !== "" || q.trim() !== "";
  const tabItems: PageTab<StaffMemberStatus>[] = (["active", "invited", "inactive"] as const)
    .filter((id) => id !== "invited" || (counts?.invited ?? 0) > 0 || status === "invited")
    .map((id) => ({ id, label: TAB_LABELS[id], count: counts?.[id] }));
  const showTabs = !counts || counts.active + counts.invited + counts.inactive > 0 || status !== "active";
  const add =
    !readOnly && can("staff.add") ? (
      <Link to="/staff/new" className={primaryLink}>
        <Plus className="size-4" aria-hidden />
        Add staff
      </Link>
    ) : undefined;

  return (
    <div className="space-y-6">
      <StudentFormHeader
        title="All Staff"
        current="Staff"
        crumbs={[{ label: "Dashboard", to: "/dashboard" }]}
        actions={
          <>
            {!readOnly && can("staff.settings") && <ManageFieldsLink to="/staff/fields" tip="Choose what Add staff asks, and add fields of your own." />}
            {add}
          </>
        }
      />

      <section aria-label="Staff counts" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="Staff" value={counts?.active ?? null} icon={UsersRound} tone="primary" />
        <StatTile label="Also teach" value={summary?.alsoTeach ?? null} icon={UserRoundCheck} tone="success" />
        <StatTile label="Without login" value={summary?.withoutLogin ?? null} icon={KeyRound} tone="warning" />
        <StatTile label="Inactive" value={counts?.inactive ?? null} icon={UserRoundMinus} tone="navy" />
      </section>

      {showTabs && <PageTabs label="Which staff to show" tabs={tabItems} value={status} onChange={(next) => change({ status: next })} />}

      <TabPanel tab={status} className="space-y-6">
        <FilterBar label="Find staff">
          <FilterSearch>
            <Input
              aria-label="Search staff"
              icon={Search}
              maxLength={60}
              placeholder="Search by name, email or mobile"
              value={text}
              onFocus={() => (typing.current = true)}
              onBlur={() => (typing.current = false)}
              onChange={(e) => {
                setText(e.target.value);
                window.clearTimeout(timer.current);
                const value = e.target.value;
                timer.current = window.setTimeout(() => latestChange.current({ q: value }), 300);
              }}
            />
          </FilterSearch>
          <FilterSelect id="staff-filter-role" name="Role" all="All roles" value={role} options={STAFF_ROLES.map((r) => ({ value: r.key, label: r.label }))} onChange={(v) => change({ role: v })} />
        </FilterBar>

        {res.isLoading ? (
          <Skeleton className="h-64 rounded-2xl" />
        ) : res.error && !res.data ? (
          <Card className="flex flex-col items-center gap-3 py-10 text-center">
            <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the staff."}</p>
            <Button variant="outline" onClick={() => res.refetch()}>
              Try again
            </Button>
          </Card>
        ) : items.length === 0 ? (
          searching ? (
            <StudentsNotice
              icon={SearchX}
              tone="navy"
              title="No staff member matches"
              actions={
                role ? (
                  <Button variant="outline" onClick={() => change({ role: "" })}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          ) : status === "inactive" ? (
            <StudentsNotice icon={UserCog} tone="primary" title="No inactive staff" />
          ) : (
            <StudentsNotice icon={UserCog} tone="primary" title="No staff yet" actions={add} />
          )
        ) : (
          <div className={cn("overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card transition-opacity", res.isFetching && "opacity-70")}>
            <div className="overflow-x-auto">
              <table aria-label="Staff" aria-busy={res.isFetching || undefined} className="w-full border-collapse text-sm">
                <thead className="border-b border-border bg-background">
                  <tr>
                    <th scope="col" className={TH}>
                      Staff
                    </th>
                    <th scope="col" className={cn(TH, "hidden xl:table-cell")}>
                      Contact
                    </th>
                    <th scope="col" className={TH}>
                      Role
                    </th>
                    <th scope="col" className={cn(TH, "hidden lg:table-cell")}>
                      Designation
                    </th>
                    <th scope="col" className={cn(TH, "hidden lg:table-cell")}>
                      Joining date
                    </th>
                    <th scope="col" className={cn(TH, "hidden md:table-cell")}>
                      Login
                    </th>
                    <th scope="col" className={cn(TH, "hidden w-14 pr-4 text-right sm:table-cell")}>
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((m) => (
                    <StaffRow key={m.id} member={m} mayEdit={!readOnly && can("staff.edit")} />
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex min-h-14 items-center justify-between gap-3 border-t border-border px-4 py-2">
              <div className="min-w-0 flex-1">
                <StudentPager
                  noun="staff member"
                  page={{ page: current, limit, total: items.length, totalPages, items: shown }}
                  limit={limit}
                  onPage={(next) => change({ page: next === 1 ? "" : String(next) })}
                  onLimit={(next) => change({ rows: next === STUDENT_PAGE_SIZES[0] ? "" : String(next) })}
                />
              </div>
              {role && (
                <Button variant="ghost" size="sm" onClick={() => change({ role: "" })}>
                  <FilterX className="size-4" aria-hidden />
                  Clear filters
                </Button>
              )}
            </div>
          </div>
        )}
      </TabPanel>
    </div>
  );
}
