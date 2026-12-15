import { Bus } from "lucide-react";
import { useGetPersonBusChoicesQuery } from "../../redux/api/transportApi";
import type { usePersonBus } from "../../hooks/usePersonBus";
import { Field } from "../ui/Field";
import { Select } from "../ui/Select";
import { Switch } from "../ui/Switch";
import { FormSection } from "../students/form/FormSection";
import { FORM_GRID } from "../students/form/formGrid";

/**
 * The School bus card of a teacher or a staff member: the switch "School bus needed", then the route (with its bus number) and under it the
 * stops the route has. No boarding stop is asked. Not shown while the school has no route and the person has no bus.
 */
export function PersonBusCard({ bus, index = 0, showError = false }: { bus: ReturnType<typeof usePersonBus>; index?: number; showError?: boolean }) {
  const { data, isFetching } = useGetPersonBusChoicesQuery();
  const routes = data?.data.items ?? [];
  const { value } = bus;
  const options = routes.map((r) => ({ value: r.id, label: r.vehicle ? `${r.name} · ${r.vehicle}` : r.name }));
  // A route closed since stays shown as saved.
  const saved = value.routeId && !routes.some((r) => r.id === value.routeId) && !isFetching ? [{ value: value.routeId, label: "Route chosen earlier" }] : [];
  const stops = routes.find((r) => r.id === value.routeId)?.stops ?? [];
  const error = showError && bus.missing ? "Choose the route" : undefined;

  if (!value.on && routes.length === 0) return null;
  return (
    <FormSection index={index} icon={Bus} title="School bus">
      <div className="space-y-4">
        <Switch checked={value.on} onChange={(on) => bus.setValue({ on, routeId: on ? value.routeId : "" })}>
          School bus needed
        </Switch>
        {value.on && (
          <div className={FORM_GRID}>
            <Field id="person-bus-route" label="Route" error={error}>
              <Select
                id="person-bus-route"
                value={value.routeId}
                options={[...saved, ...options]}
                placeholder={isFetching ? "Loading…" : "Choose the route"}
                invalid={!!error}
                onChange={(routeId) => bus.setValue({ on: true, routeId })}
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
      </div>
    </FormSection>
  );
}
