import { Bus } from "lucide-react";
import { fieldId, type StudentForm } from "../../../hooks/useStudentForm";
import { useGetBusChoicesQuery } from "../../../redux/api/studentsApi";
import { Field } from "../../ui/Field";
import { Select } from "../../ui/Select";
import { Switch } from "../../ui/Switch";
import { FormSection } from "./FormSection";
import { FORM_GRID } from "./formGrid";

/**
 * The school bus (2026-12-15, owner: "bus facility chahiye to tick karke bus assign; purane aur bulk upload wale bachchon ko bhi"): the child
 * takes a bus of the school. Switched on, the route is chosen from the school's open routes (with the bus number), then the stop the child
 * boards at. Saved with the student, the child is on that route and their parent sees the bus in the parent app. Used when a student is
 * admitted and when one already in the school is edited. Not shown while the school has no route to choose and the child has no bus.
 */
export function SchoolBusCard({ form, index }: { form: StudentForm; index: number }) {
  const bus = form.values.schoolBus;
  const { data, isFetching } = useGetBusChoicesQuery();
  const routes = data?.data.items ?? [];
  const options = routes.map((r) => ({ value: r.id, label: r.vehicle ? `${r.name} · ${r.vehicle}` : r.name }));
  // A route closed since stays shown as saved.
  const saved = bus.routeId && !routes.some((r) => r.id === bus.routeId) && !isFetching ? [{ value: bus.routeId, label: "Route chosen earlier" }] : [];
  const chosen = routes.find((r) => r.id === bus.routeId);
  const stops = [...(chosen?.stops ?? []), ...(bus.stop && !chosen?.stops.includes(bus.stop) && bus.stop ? [bus.stop] : [])];
  const routeError = form.errorOf("schoolBus.routeId") ?? form.errorOf("busRouteId");
  const stopError = form.errorOf("schoolBus.stop") ?? form.errorOf("busStop");

  if (!bus.on && routes.length === 0) return null;
  return (
    <FormSection index={index} icon={Bus} title="School bus">
      <div className="space-y-4">
        <Switch
          checked={bus.on}
          onChange={(on) => {
            form.set("schoolBus.on", on);
            if (!on) {
              form.set("schoolBus.routeId", "");
              form.set("schoolBus.stop", "");
            }
          }}
        >
          School bus needed
        </Switch>
        {bus.on && (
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
            <Field id={fieldId("schoolBus.stop")} label="Boarding stop" error={stopError}>
              <Select
                id={fieldId("schoolBus.stop")}
                value={bus.stop}
                options={stops.map((s) => ({ value: s, label: s }))}
                placeholder={bus.routeId ? "Choose the stop" : "Choose the route first"}
                disabled={!bus.routeId}
                invalid={!!stopError}
                onChange={(stop) => form.set("schoolBus.stop", stop)}
              />
            </Field>
          </div>
        )}
      </div>
    </FormSection>
  );
}
