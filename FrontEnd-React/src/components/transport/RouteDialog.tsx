import { TimeBox } from "../ui/TimeBox";
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Route as RouteIcon, Trash2 } from "lucide-react";
import { useCreateRouteMutation, useGetCrewQuery, useGetVehiclesQuery, useUpdateRouteMutation } from "../../redux/api/transportApi";
import type { CrewMember, RouteBody, TransportRoute } from "../../types";
import { CrewDialog } from "./CrewDialog";
import { getApiError } from "../../utils/apiErrors";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { Input, Textarea } from "../ui/Input";
import { Select } from "../ui/Select";
import { Switch } from "../ui/Switch";
import { useToast } from "../ui/toast-context";
import { fieldErrorsOf } from "../../utils/transport";

const NONE = "";
const ADD_DRIVER = "__add_driver__";
const emptyStop = () => ({ name: "", pickupTime: "", dropTime: "", fee: "" });

const bodyOf = (r?: TransportRoute): RouteBody =>
  r
    ? {
        // An older route with only a name starts with it in the From box, so it is saved with two places.
        from: r.from ?? r.name,
        to: r.to ?? "",
        vehicleId: r.vehicleId,
        attendantId: r.attendantId,
        morningStart: r.morningStart ?? "",
        afternoonStart: r.afternoonStart ?? "",
        stops: r.stops.map((s) => ({ name: s.name, pickupTime: s.pickupTime ?? "", dropTime: s.dropTime ?? "", fee: s.fee === null ? "" : String(s.fee) })),
        notes: r.notes ?? "",
        isActive: r.isActive,
      }
    : { from: "", to: "", vehicleId: null, attendantId: null, morningStart: "", afternoonStart: "", stops: [emptyStop()], notes: "" };

/**
 * Add a route, or change one: the place it starts from and the place it goes to (its name is "From to To"), the vehicle and the attendant
 * (from the school's own list, or none yet; the driver is the vehicle's, changed on the Routes page; no attendant is asked here, an older route keeps
 * its own), when the vehicle leaves the school after the day, and the stops in the order the vehicle reaches them, each with the approximate time it
 * comes to pick the children up and, if the school wants, the time it drops them. The route's morning start is the first stop's time. The monthly fee
 * of a stop is not asked here (an older route keeps its own).
 */
export function RouteDialog({ route, onClose }: { route?: TransportRoute; onClose: () => void }) {
  const [form, setForm] = useState<RouteBody>(() => bodyOf(route));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  // The stop whose name box takes the cursor (the one just added).
  const [focusAt, setFocusAt] = useState<number | null>(null);
  const [addingDriver, setAddingDriver] = useState(false);
  const [added, setAdded] = useState<CrewMember[]>([]);
  const vehicles = useGetVehiclesQuery({ status: "active" }).data?.data.items ?? [];
  const crew = useGetCrewQuery({ status: "active", role: "driver" }).data?.data.items;
  const [create, creating] = useCreateRouteMutation();
  const [update, updating] = useUpdateRouteMutation();
  const { push } = useToast();
  const busy = creating.isLoading || updating.isLoading;
  const set = <K extends keyof RouteBody>(key: K, value: RouteBody[K]) => setForm((f) => ({ ...f, [key]: value }));

  // The people of a route that were made inactive stay in the list as they are, so saving the route does not drop them silently.
  const pickList = <T extends { id: string }>(items: T[], label: (t: T) => string, extra?: { id: string; label: string }) => [
    { value: NONE, label: "Choose a vehicle" },
    ...items.map((t) => ({ value: t.id, label: label(t) })),
    ...(extra && !items.some((t) => t.id === extra.id) ? [{ value: extra.id, label: extra.label }] : []),
  ];
  const vehicleOptions = pickList(vehicles, (v) => `${v.number} (${v.registrationNumber})`, route?.vehicle ? { id: route.vehicle.id, label: `${route.vehicle.number} (${route.vehicle.registrationNumber})` } : undefined);

  const addStop = () => {
    setFocusAt(form.stops.length);
    set("stops", [...form.stops, emptyStop()]);
  };
  // The route's driver is the vehicle's: shown when it has one; when it has none, one is chosen here (a driver on no other vehicle).
  const chosen = vehicles.find((v) => v.id === form.vehicleId);
  const usual = form.vehicleId ? (chosen ? chosen.driver : route?.vehicleId === form.vehicleId ? route.driver : null) : null;
  // A driver made from here is listed at once, before the school's list is read again.
  const everyone = [...(crew ?? []), ...added.filter((a) => !(crew ?? []).some((c) => c.id === a.id))];
  const freeDrivers = [
    { value: NONE, label: "Choose a driver" },
    ...everyone.filter((c) => c.role === "driver" && c.isActive && !c.vehicle).sort((x, y) => x.name.localeCompare(y.name)).map((c) => ({ value: c.id, label: `${c.name} · ${c.mobile}` })),
    { value: ADD_DRIVER, label: "Add driver" },
  ];
  const setStop = (i: number, patch: Partial<RouteBody["stops"][number]>) => set("stops", form.stops.map((s, at) => (at === i ? { ...s, ...patch } : s)));
  const move = (i: number, by: -1 | 1) => {
    const next = [...form.stops];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    set("stops", next);
  };

  async function save() {
    setProblem(null);
    const local: Record<string, string> = {};
    if (!form.vehicleId) local.vehicleId = "Choose the vehicle";
    else if (!usual && !form.driverId) local.driverId = "Choose the driver";
    if (!form.from.trim()) local.from = "Enter the place the route starts from";
    if (!form.to.trim()) local.to = "Enter the place the route goes to";
    if (form.stops.some((s) => !s.name.trim() && (s.pickupTime || s.dropTime || s.fee))) local.stops = "Give each stop a name, or take it away";
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      const stops = form.stops.filter((s) => s.name.trim());
      const body = { ...form, driverId: usual ? null : form.driverId || null, morningStart: stops[0]?.pickupTime ?? "", stops };
      if (route) await update({ id: route.id, body }).unwrap();
      else await create(body).unwrap();
      push("success", route ? "Route saved" : "Route added");
      onClose();
    } catch (err) {
      setErrors(fieldErrorsOf(err, getApiError));
      setProblem(getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  return (
    <AppModal
      title={route ? `Change ${route.name}` : "Add route"}
      icon={RouteIcon}
      size="lg"
      wide
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={busy}>
            {route ? "Save" : "Add route"}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="route-from" label="From" error={errors.from}>
          <Input id="route-from" value={form.from} onChange={(e) => set("from", e.target.value)} placeholder="Arera Colony" maxLength={45} />
        </Field>
        <Field id="route-to" label="To" error={errors.to}>
          <Input id="route-to" value={form.to} onChange={(e) => set("to", e.target.value)} placeholder="School" maxLength={45} />
        </Field>
        <Field id="route-vehicle" label="Vehicle" error={errors.vehicleId}>
          <Select id="route-vehicle" value={form.vehicleId ?? NONE} onChange={(v) => setForm((f) => ({ ...f, vehicleId: v || null, driverId: null }))} options={vehicleOptions} />
        </Field>
        <Field id="route-driver" label="Driver" error={errors.driverId}>
          {usual ? (
            <Input id="route-driver" value={`${usual.name} · ${usual.mobile}`} disabled readOnly />
          ) : (
            <Select id="route-driver" value={form.driverId ?? NONE} onChange={(v) => (v === ADD_DRIVER ? setAddingDriver(true) : set("driverId", v || null))} options={freeDrivers} disabled={!form.vehicleId} />
          )}
        </Field>
        <Field id="route-afternoonStart" label="Leaves the school at" optional error={errors.afternoonStart}>
          <TimeBox id="route-afternoonStart" label="Leaves the school at" clearable value={form.afternoonStart} onChange={(v) => set("afternoonStart", v)} />
        </Field>
      </div>

      <section aria-label="Stops" className="space-y-2">
        <h3 className="text-body-label font-semibold text-foreground">Stops, in the order the vehicle reaches them</h3>
        {errors.stops && <p className="text-sm text-danger">{errors.stops}</p>}
        <ul className="space-y-2">
          {form.stops.map((s, i) => (
            <li key={i} aria-label={`Stop ${i + 1}`} className="grid items-center gap-x-2 gap-y-2 rounded-xl border border-border bg-background/60 p-2.5 grid-cols-[2rem_minmax(0,1fr)_auto]">
              <span className="text-center text-sm font-bold text-foreground-muted">{i + 1}</span>
              <Input
                aria-label={`Stop ${i + 1} name`}
                value={s.name}
                autoFocus={focusAt === i}
                onChange={(e) => setStop(i, { name: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && i === form.stops.length - 1 && s.name.trim()) {
                    e.preventDefault();
                    addStop();
                  }
                }}
                placeholder="Stop name"
                maxLength={60}
              />
              <span className="flex justify-end gap-1">
                <Button variant="ghost" size="sm" aria-label={`Move stop ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp className="size-4" aria-hidden />
                </Button>
                <Button variant="ghost" size="sm" aria-label={`Move stop ${i + 1} down`} disabled={i === form.stops.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown className="size-4" aria-hidden />
                </Button>
                <Button variant="ghost" size="sm" aria-label={`Remove stop ${i + 1}`} onClick={() => set("stops", form.stops.filter((_, at) => at !== i))}>
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </span>
              <div className="col-start-2 col-span-2 flex flex-wrap gap-x-5 gap-y-2">
                <div className="space-y-1">
                  <p className="text-caption-subtle">Pick-up time (approx)</p>
                  <TimeBox label={`Stop ${i + 1} pick-up time`} clearable value={s.pickupTime} onChange={(pickupTime) => setStop(i, { pickupTime })} />
                </div>
                <div className="space-y-1">
                  <p className="text-caption-subtle">Drop time (approx)</p>
                  <TimeBox label={`Stop ${i + 1} drop time`} clearable value={s.dropTime} onChange={(dropTime) => setStop(i, { dropTime })} />
                </div>
              </div>
            </li>
          ))}
        </ul>
        <Button variant="outline" onClick={addStop}>
          <Plus className="size-4" aria-hidden />
          Add stop
        </Button>
      </section>

      <Field id="route-notes" label="Note" optional error={errors.notes}>
        <Textarea id="route-notes" rows={2} value={form.notes} onChange={(e) => set("notes", e.target.value)} maxLength={300} />
      </Field>
      {route && (
        <Switch checked={form.isActive ?? true} onChange={(on) => set("isActive", on)}>
          Running (switch off when the route is closed)
        </Switch>
      )}
      <ModalError message={problem} />
      {addingDriver && (
        <CrewDialog
          role="driver"
          onClose={() => setAddingDriver(false)}
          onAdded={(made) => {
            setAdded((list) => [...list, made]);
            set("driverId", made.id);
          }}
        />
      )}
    </AppModal>
  );
}
