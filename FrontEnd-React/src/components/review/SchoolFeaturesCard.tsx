import { ToggleRight } from "lucide-react";
import { useGetSchoolFeaturesQuery, useSetSchoolFeaturesMutation } from "../../redux/api/tenantApi";
import { getApiError } from "../../utils/apiErrors";
import { Button } from "../ui/Button";
import { Skeleton } from "../ui/Skeleton";
import { Switch } from "../ui/Switch";
import { useToast } from "../ui/toast-context";
import { useAsk } from "../ui/useAsk";

/** The super admin's switches of one approved school (docs/feature-switches.md). Each change is saved at once. */
export function SchoolFeaturesCard({ schoolId }: { schoolId: string }) {
  const res = useGetSchoolFeaturesQuery(schoolId);
  const [save, saving] = useSetSchoolFeaturesMutation();
  const { push } = useToast();
  const sure = useAsk();
  const data = res.data?.data;

  async function put(disabled: string[], done: string) {
    try {
      await save({ id: schoolId, disabled }).unwrap();
      push("success", done);
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  // Until the list is read again after a save, what was sent is what the school has: the next switch must be built from it.
  const busy = saving.isLoading || (saving.isSuccess && res.isFetching);
  const off = busy && saving.originalArgs?.id === schoolId ? saving.originalArgs.disabled : (data?.disabled ?? []);
  const groups = [...new Set(data?.features.map((f) => f.group))];

  return (
    <section aria-label="Features" className="rounded-2xl border border-border bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-center gap-2.5">
        <ToggleRight className="size-5 text-primary" aria-hidden />
        <h2 className="text-section-heading">Features</h2>
        {off.length > 0 && (
          <>
            <span className="text-sm text-foreground-muted">{off.length} off</span>
            <Button variant="outline" size="sm" className="ml-auto" disabled={busy} onClick={() => sure.ask({ say: "Every feature will be turned on for this school.", yes: "Yes, turn all on" }, () => put([], "All features turned on."))}>
              Turn all on
            </Button>
          </>
        )}
      </div>
      <p className="mt-2 text-sm text-foreground-muted">
        A feature switched off shows grey and cannot be clicked in the school's website and staff app. The parent app does not change.
      </p>
      {!data ? (
        res.error ? (
          <p className="mt-3 text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the features."}</p>
        ) : (
          <Skeleton className="mt-3 h-48 rounded-xl" />
        )
      ) : (
        groups.map((group) => (
          <fieldset key={group} className="mt-4">
            <legend className="text-[11px] font-bold uppercase tracking-wider text-foreground-muted">{group}</legend>
            <ul className="mt-1 divide-y divide-border/70">
              {data.features
                .filter((f) => f.group === group)
                .map((f) => (
                  <li key={f.key} className="py-2.5">
                    <Switch
                      checked={!off.includes(f.key)}
                      busy={busy}
                      onChange={(on) =>
                        sure.ask({ say: `${f.label} will be turned ${on ? "on" : "off"} for this school.`, yes: on ? "Yes, turn on" : "Yes, turn off" }, () =>
                          put(on ? off.filter((k) => k !== f.key) : [...off, f.key], `${f.label} turned ${on ? "on" : "off"}.`)
                        )
                      }
                    >
                      {f.label}
                    </Switch>
                    <p className="mt-1 text-xs text-foreground-muted">{f.hint}</p>
                  </li>
                ))}
            </ul>
          </fieldset>
        ))
      )}
      {sure.dialog}
    </section>
  );
}
