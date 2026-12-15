import { useState } from "react";
import { Archive, CircleAlert, IdCard, KeyRound, Mail, Pencil, Phone, Plus, UserRoundCheck, UserRoundCog, UsersRound } from "lucide-react";
import { AttentionCard, ListBar, PaperPill } from "../../components/transport/TransportBits";
import { AppLoginDialog } from "../../components/transport/AppLoginDialog";
import { ConfirmModal } from "../../components/classes/ConfirmModal";
import { CrewDialog } from "../../components/transport/CrewDialog";
import { StatTile } from "../../components/dashboard/school/StatTile";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/toast-context";
import { useCan } from "../../hooks/useCan";
import { useGetCrewQuery, useGetTransportSummaryQuery, useUpdateCrewMutation } from "../../redux/api/transportApi";
import type { CrewMember, CrewRole, TransportStatus } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { formatDay } from "../../utils/academicYear";
import { cn, initials } from "../../utils/helpers";

const TH = "whitespace-nowrap px-4 py-3 text-left text-[13.5px] font-semibold text-foreground";

const ROLE_CHIPS: { value: CrewRole | "all"; label: string }[] = [
  { value: "all", label: "Everyone" },
  { value: "driver", label: "Drivers" },
  { value: "attendant", label: "Attendants" },
];

/**
 * Transport > Drivers (`/transport/drivers`): the school's drivers and attendants (conductors, bus aunties and uncles): name, mobile and the
 * number to call in an emergency, a driver's licence number and how long it is valid, and the routes they run. Licences to renew are said
 * above the list. A person who may change transport adds and changes people.
 */
export default function DriversPage() {
  const can = useCan();
  const mayChange = can("transport.manage");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<TransportStatus>("active");
  const [role, setRole] = useState<CrewRole | "all">("all");
  const [dialog, setDialog] = useState<{ person?: CrewMember; role?: CrewRole } | null>(null);
  const res = useGetCrewQuery({ search: search.trim(), status, role });
  const [loginFor, setLoginFor] = useState<CrewMember | null>(null);
  // A person who leaves the school is made inactive, never deleted (their routes and history keep their name); making them inactive asks first.
  const [leaving, setLeaving] = useState<CrewMember | null>(null);
  const [update] = useUpdateCrewMutation();
  const { push } = useToast();
  async function makeActive(p: CrewMember) {
    try {
      await update({ id: p.id, body: { isActive: true } }).unwrap();
      push("success", `${p.name} is active`);
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not make them active. Please try again.");
    }
  }
  // A new staff record needs "add staff"; a login for the one there is needs "change staff".
  const mayGiveLogin = (p: CrewMember) => can(p.appLogin.staffId ? "staff.edit" : "staff.add");
  const summary = useGetTransportSummaryQuery().data?.data;
  const people = res.data?.data.items;

  const add = (
    <>
      <Button variant="outline" onClick={() => setDialog({ role: "attendant" })}>
        <Plus className="size-4" aria-hidden />
        Add attendant
      </Button>
      <Button onClick={() => setDialog({ role: "driver" })}>
        <Plus className="size-4" aria-hidden />
        Add driver
      </Button>
    </>
  );

  return (
    <div className="space-y-6">
      <StudentFormHeader title="Drivers" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} actions={mayChange ? add : undefined} />

      <section aria-label="About the drivers" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Drivers" value={summary?.drivers.total ?? null} icon={UserRoundCog} tone="primary" />
        <StatTile label="Attendants" value={summary?.drivers.attendants ?? null} icon={UsersRound} tone="info" />
        <StatTile label="Routes without a driver" value={summary?.routes.withoutDriver ?? null} icon={IdCard} tone={summary && summary.routes.withoutDriver > 0 ? "warning" : "success"} />
        <StatTile label="Papers to renew" value={summary?.attentionCount ?? null} icon={CircleAlert} tone={summary && summary.attentionCount > 0 ? "warning" : "success"} />
      </section>

      {summary && <AttentionCard items={summary.attention} kind="driver" />}

      <ListBar
        search={search}
        onSearch={setSearch}
        placeholder="Search by name, mobile, email or licence"
        status={status}
        onStatus={setStatus}
        extra={
          <div role="radiogroup" aria-label="Who" className="inline-flex gap-1 rounded-xl border border-border bg-surface p-1 shadow-sm">
            {ROLE_CHIPS.map((c) => (
              <label key={c.value} className="relative">
                <input type="radio" name="crew-role" className="peer sr-only" checked={role === c.value} onChange={() => setRole(c.value)} />
                <span className="inline-flex h-9 cursor-pointer items-center rounded-lg px-3.5 text-sm font-semibold text-foreground-muted transition-colors peer-checked:bg-primary-soft peer-checked:text-primary-deep peer-focus-visible:ring-4 peer-focus-visible:ring-primary/20">{c.label}</span>
              </label>
            ))}
          </div>
        }
      />

      {!people ? (
        res.error ? (
          <Card className="flex flex-col items-center gap-3 py-12 text-center">
            <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the drivers."}</p>
            <Button variant="outline" onClick={() => void res.refetch()}>
              Try again
            </Button>
          </Card>
        ) : (
          <Skeleton className="h-64 rounded-2xl" />
        )
      ) : people.length === 0 ? (
        <StudentsNotice icon={UserRoundCog} tone="primary" title={search || status !== "active" || role !== "all" ? "Nobody matches" : "No drivers yet"} actions={mayChange && !search && status === "active" && role === "all" ? add : undefined} />
      ) : (
        <Card className="overflow-x-auto">
          <table aria-label="Drivers and attendants" className="w-full min-w-[68rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border bg-surface-muted/60">
                <th scope="col" className={TH}>Name</th>
                <th scope="col" className={TH}>Contact</th>
                <th scope="col" className={TH}>Licence</th>
                <th scope="col" className={TH}>Vehicle</th>
                <th scope="col" className={TH}>Routes</th>
                <th scope="col" className={TH}>App login</th>
                <th scope="col" className={TH}>Status</th>
                {mayChange && <th scope="col" className="px-2"><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {people.map((p) => (
                <tr key={p.id} className={cn("transition-colors hover:bg-surface-muted/40", !p.isActive && "opacity-60")}>
                  <td className="px-4 py-3.5 align-middle">
                    <div className="flex items-center gap-3">
                      <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-bold text-primary-deep">
                        {initials(p.name)}
                      </span>
                      <div className="min-w-0">
                        <span className="block truncate font-bold text-foreground">{p.name}</span>
                        <span className="block text-xs text-foreground-muted">{p.role === "driver" ? "Driver" : "Attendant"}{p.joiningDate ? ` · joined ${formatDay(p.joiningDate)}` : ""}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 align-middle">
                    <span className="flex items-center gap-1.5 font-semibold tabular-nums text-foreground">
                      <Phone className="size-3.5 shrink-0 text-foreground-muted" aria-hidden />
                      {p.mobile}
                    </span>
                    {p.email && (
                      <span className="mt-1 flex items-center gap-1.5 text-xs text-foreground-muted">
                        <Mail className="size-3.5 shrink-0" aria-hidden />
                        <span className="max-w-[15rem] truncate">{p.email}</span>
                      </span>
                    )}
                    {p.emergencyMobile && <span className="mt-0.5 block pl-5 text-xs tabular-nums text-foreground-muted">Alternate {p.emergencyMobile}</span>}
                  </td>
                  <td className="px-4 py-3.5 align-middle">
                    {p.license ? (
                      <>
                        {p.licenseNumber && <span className="mb-1 block text-[13px] font-semibold tabular-nums text-foreground">{p.licenseNumber}</span>}
                        <PaperPill paper={p.license} bare />
                      </>
                    ) : (
                      <span className="text-foreground-muted">-</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 align-middle">
                    {p.role !== "driver" ? <span className="text-foreground-muted">-</span> : p.vehicle ? <Badge tone="info">{p.vehicle.number}</Badge> : <span className="text-foreground-muted">None yet</span>}
                  </td>
                  <td className="px-4 py-3.5 align-middle">
                    {p.routes.length > 0 ? (
                      <span className="flex flex-wrap gap-1.5">
                        {p.routes.map((r) => (
                          <Badge key={r} tone="primary">{r}</Badge>
                        ))}
                      </span>
                    ) : (
                      <span className="text-foreground-muted">None yet</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 align-middle">
                    {p.role !== "driver" ? (
                      <span className="text-foreground-muted">-</span>
                    ) : p.appLogin.state === "active" ? (
                      <Badge tone="success">Can sign in</Badge>
                    ) : (
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {p.appLogin.state === "invited" && <Badge tone="warning">Invited</Badge>}
                        {p.isActive && mayGiveLogin(p) ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="-mx-1 h-8 px-2 font-semibold text-primary hover:text-primary-deep"
                            aria-label={`${p.appLogin.state === "invited" ? "Send invitation again to" : "Give app login to"} ${p.name}`}
                            onClick={() => setLoginFor(p)}
                          >
                            <KeyRound className="size-3.5" aria-hidden />
                            {p.appLogin.state === "invited" ? "Send again" : "Give app login"}
                          </Button>
                        ) : (
                          p.appLogin.state === "none" && <Badge>No login</Badge>
                        )}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 align-middle">
                    <Badge tone={p.isActive ? "success" : "neutral"}>{p.isActive ? "Working" : "Inactive"}</Badge>
                  </td>
                  {mayChange && (
                    <td className="px-2 py-3.5 align-middle">
                      <div className="flex items-center justify-end gap-2">
                        <Button variant="outline" size="sm" aria-label={`Change ${p.name}`} onClick={() => setDialog({ person: p })}>
                          <Pencil className="size-4" aria-hidden />
                        </Button>
                        {p.isActive ? (
                          <Button variant="ghost" size="sm" aria-label={`Make ${p.name} inactive`} onClick={() => setLeaving(p)}>
                            <Archive className="size-4" aria-hidden />
                            Make inactive
                          </Button>
                        ) : (
                          <Button variant="outline" size="sm" aria-label={`Make ${p.name} active`} onClick={() => void makeActive(p)}>
                            <UserRoundCheck className="size-4" aria-hidden />
                            Make active
                          </Button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {dialog && <CrewDialog person={dialog.person} role={dialog.role} onClose={() => setDialog(null)} />}
      {leaving && (
        <ConfirmModal
          title={`Make ${leaving.name} inactive?`}
          confirmLabel="Make inactive"
          icon={Archive}
          tone="primary"
          onClose={() => setLeaving(null)}
          onConfirm={async () => {
            await update({ id: leaving.id, body: { isActive: false } }).unwrap();
            push("success", `${leaving.name} is inactive`);
          }}
        >
          <p>They will no longer be in the working list, and cannot sign in to the app to start trips. Nothing is deleted: you can make them active again from the Inactive list.</p>
          {leaving.vehicle && <p>They will be taken off {leaving.vehicle.number}, so another driver can be given it.</p>}
          {leaving.routes.length > 0 && <p>They are still on {leaving.routes.join(", ")}: choose another {leaving.role} for {leaving.routes.length === 1 ? "it" : "them"}.</p>}
        </ConfirmModal>
      )}
      {loginFor && <AppLoginDialog person={loginFor} onClose={() => setLoginFor(null)} />}
    </div>
  );
}
