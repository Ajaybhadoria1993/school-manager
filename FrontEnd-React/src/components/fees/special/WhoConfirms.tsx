import { useState } from "react";
import { Search, UserRoundCheck } from "lucide-react";
import { useGetFeeConfirmersQuery, useSaveFeeConfirmersMutation } from "../../../redux/api/feesApi";
import type { FeeConfirmer } from "../../../types";
import { SEARCH_FROM } from "../../../utils/specialFees";
import { useSave } from "../../classes/useSave";
import { AppModal, CancelButton, ModalError } from "../../ui/AppModal";
import { Button } from "../../ui/Button";
import { Input } from "../../ui/Input";
import { useToast } from "../../ui/toast-context";

/** Who decides on special fees besides the school admin. The admin chooses people by name here: one teacher, not every teacher. */
export function WhoConfirms() {
  const [open, setOpen] = useState(false);
  const people = useGetFeeConfirmersQuery().data?.data.people;
  if (!people) return null;
  const chosen = people.filter((p) => p.chosen);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-surface px-4 py-3 text-sm">
      <UserRoundCheck className="size-4 shrink-0 text-primary" aria-hidden />
      <p className="min-w-0 flex-1 basis-60 text-foreground-muted">
        <span className="font-semibold text-foreground">Who can decide:</span> {["School admin", ...chosen.map((p) => `${p.name} (${p.role})`)].join(", ")}
      </p>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        {chosen.length === 0 ? "Let others decide too" : "Change"}
      </Button>
      {open && <PeopleDialog people={people} onClose={() => setOpen(false)} />}
    </div>
  );
}

function PeopleDialog({ people, onClose }: { people: FeeConfirmer[]; onClose: () => void }) {
  const { push } = useToast();
  const [save] = useSaveFeeConfirmersMutation();
  const { busy, error, run } = useSave(onClose);
  const [search, setSearch] = useState("");
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set(people.filter((p) => p.chosen).map((p) => p.userId)));
  const wanted = search.trim().toLowerCase();
  const shown = people.filter((p) => `${p.name} ${p.role}`.toLowerCase().includes(wanted));

  const tick = (userId: string, on: boolean) =>
    setTicked((now) => {
      const next = new Set(now);
      if (on) next.add(userId);
      else next.delete(userId);
      return next;
    });

  return (
    <AppModal
      title="Who can decide on special fees?"
      icon={UserRoundCheck}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton onClose={onClose} disabled={busy} />
          <Button
            loading={busy}
            onClick={() =>
              void run(async () => {
                await save([...ticked]).unwrap();
                push("success", "Saved");
              })
            }
          >
            Save
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">The school admin always can. Anyone you tick gets this page in their menu, and a notification when special fees need an OK.</p>
      {people.length > SEARCH_FROM && <Input aria-label="Search people" icon={Search} placeholder="Search name or role" maxLength={60} value={search} onChange={(e) => setSearch(e.target.value)} />}
      {shown.length === 0 ? (
        <p className="rounded-xl bg-background px-4 py-6 text-center text-sm text-foreground-muted">{people.length === 0 ? "No teacher or staff member can sign in yet. Give them a login first." : "Nobody matches."}</p>
      ) : (
        <ul aria-label="Teachers and staff" className="max-h-80 divide-y divide-surface-muted overflow-y-auto rounded-xl border border-border">
          {shown.map((p) => (
            <li key={p.userId}>
              <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5 text-sm hover:bg-background">
                <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={ticked.has(p.userId)} onChange={(e) => tick(p.userId, e.target.checked)} />
                <span className="min-w-0 flex-1 font-semibold text-foreground">{p.name}</span>
                <span className="text-foreground-muted">{p.role}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
