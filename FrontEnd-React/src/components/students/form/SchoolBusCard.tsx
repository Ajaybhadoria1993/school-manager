import { Link } from "react-router";
import { Bus } from "lucide-react";
import { fieldId, type StudentForm } from "../../../hooks/useStudentForm";
import { useGetBusChoicesQuery } from "../../../redux/api/studentsApi";
import { Field } from "../../ui/Field";
import { FieldBox } from "./FieldBox";
import { Select } from "../../ui/Select";
import { Switch } from "../../ui/Switch";
import { FormSection } from "./FormSection";
import { FORM_GRID } from "./formGrid";

/**
 * The school bus (2026-12-15, owner: "bus facility chahiye to tick karke bus assign; purane aur bulk upload wale bachchon ko bhi"): the child
 * takes a bus of the school. Switched on, the route is chosen from the school's open routes (with the bus number); the stops the route has are
 * shown under it, as they are written. No boarding stop is asked (owner: the person knows the route, the parent follows the bus on the map, and
 * the school tells the family where it stops). Saved with the student, the child is on that route and their parent sees the bus in the parent
 * app. Used when a student is admitted and when one already in the school is edited. Not shown while the school has no route to choose and the
 * child has no bus, unless `always` (the Transport of a student page's More details window, 2026-12-27: "bus assign wahi Transport per rkho"):
 * then the switch is there, and with no route yet it says to make one in Transport > Routes.
 */
export function SchoolBusCard({ form, index, always = false }: { form: StudentForm; index: number; always?: boolean }) {
  const bus = form.values.schoolBus;
  const { data, isFetching } = useGetBusChoicesQuery();
  const routes = data?.data.items ?? [];
  const options = routes.map((r) => ({ value: r.id, label: r.vehicle ? `${r.name} · ${r.vehicle}` : r.name }));
  // A route closed since stays shown as saved.
  const saved = bus.routeId && !routes.some((r) => r.id === bus.routeId) && !isFetching ? [{ value: bus.routeId, label: "Route chosen earlier" }] : [];
  const stops = routes.find((r) => r.id === bus.routeId)?.stops ?? [];
  const routeError = form.errorOf("schoolBus.routeId") ?? form.errorOf("busRouteId");

  if (!always && !bus.on && routes.length === 0) return null;
  const noRoute = !isFetching && routes.length === 0 && saved.length === 0;
  return (
    <FormSection index={index} icon={Bus} title="School bus">
      <div className="space-y-4">
        {always && <p className="text-sm font-semibold text-foreground">Transport</p>}
        <Switch
          checked={bus.on}
          onChange={(on) => {
            form.set("schoolBus.on", on);
            if (!on) {
              form.set("schoolBus.routeId", "");
              form.set("schoolBus.stop", "");
              // No bus, no pickup or drop (2026-12-27, owner).
              form.set("transportRoute", "");
              form.set("transportStop", "");
            }
          }}
        >
          School bus needed
        </Switch>
        {bus.on && noRoute && (
          <p className="text-sm text-foreground-muted">
            Your school has no bus route yet. Make one in{" "}
            <Link to="/transport/routes" className="font-semibold text-primary hover:underline">
              Transport &gt; Routes
            </Link>
            , then choose it here.
          </p>
        )}
        {bus.on && !noRoute && (
          <div className={FORM_GRID}>
            <Field id={fieldId("schoolBus.routeId")} label="Route" error={routeError}>
              <Select
                id={fieldId("schoolBus.routeId")}
                value={bus.routeId}
                options={[...saved, ...options]}
                placeholder={isFetching ? "Loading…" : "Choose the route"}
                invalid={!!routeError}
                onChange={(routeId) => {
                  form.set("schoolBus.routeId", routeId);
                  form.set("schoolBus.stop", "");
                }}
              />
            </Field>
            {stops.length > 0 && (
              <div>
                <p className="mb-1.5 text-body-label font-semibold text-foreground">Stops</p>
                <ol aria-label="Stops on this route" className="flex flex-wrap gap-2">
                  {stops.map((s, i) => (
                    <li key={`${i}-${s}`} className="flex items-center gap-2 rounded-full border border-border bg-surface-muted/40 py-1 pl-1 pr-3 text-sm">
                      <span className="flex size-6 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary">{i + 1}</span>
                      {s}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}
        {bus.on && (
          <div className={FORM_GRID}>
            <FieldBox form={form} rule="transportRoute" underBus />
            <FieldBox form={form} rule="transportStop" underBus />
          </div>
        )}
      </div>
    </FormSection>
  );
}
