import { useEffect, useMemo, useState } from "react";
import { Bus, CirclePause, CirclePlay, Clock, MapPin, Phone, Play, Route as RouteIcon, Square, UserRound, Users } from "lucide-react";
import { useEndMyTripMutation, useGetMyTripQuery, usePauseMyTripMutation, useResumeMyTripMutation, useStartMyTripMutation } from "../../redux/api/transportApi";
import { useTripPings } from "../../hooks/useTripPings";
import type { LiveVehicle, TripRoute, TripVehicle } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { forgetTripKey, readLocation, readTripKey, rememberTripKey } from "../../utils/tracking";
import { etaMinutes, inWords, minutesOf, pickRoute, timeline } from "../../utils/driverTrip";
import { cn } from "../../utils/helpers";
import { agoLabel } from "../../utils/tracking";
import { clock } from "../../utils/transport";
import { ConfirmModal } from "../classes/ConfirmModal";
import { AppModal, ModalError } from "../ui/AppModal";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { useToast } from "../ui/toast-context";
import { FeatureGate } from "../../features/FeatureGate";
import { useFeaturesOff } from "../../features/featureFlags";

import { LiveMap, type MapVehicle } from "./LiveMap";
/** A reading older than this is shown as offline on the driver's own map. */
const LIVE_WITHIN_SECONDS = 120;
const REFRESH_WHILE_RUNNING_MS = 10_000;

const hello = (hour: number) => (hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");

/**
 * The driver's home on the website (2026-12-15), laid out like the "Bus Tracking" reference: a greeting with the bus and its live state, four
 * figures (bus, current location, route, due at school), the live map beside the bus details with Start / Pause / Resume / End trip, the route's
 * stops with their times (the next one marked), and how many children ride this bus. A running trip shares this browser's location with the
 * school's live map while the page stays open (`useTripPings`). Nothing is shown to a person who is not the driver of a vehicle.
 */
export function MyTripPanel({ firstName }: { firstName?: string }) {
  // The switch that takes the trip away from this school, if one is off.
  const off = useFeaturesOff().find((key) => key === "transport" || key === "busTracking");
  const [running, setRunning] = useState(false);
  const { data } = useGetMyTripQuery(undefined, { pollingInterval: running ? REFRESH_WHILE_RUNNING_MS : 0 });
  const trip = data?.data;
  const { push } = useToast();
  const [start, starting] = useStartMyTripMutation();
  const [end] = useEndMyTripMutation();
  const [pause] = usePauseMyTripMutation();
  const [resume, resuming] = useResumeMyTripMutation();
  const [pausing, setPausing] = useState(false);
  const [ending, setEnding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [hour] = useState(() => new Date().getHours());
  const [fitSignal] = useState(0);
  const live = trip?.running ?? null;
  const tripKey = live ? readTripKey(live.vehicleId) : null;
  const sending = useTripPings(off ? null : tripKey, () => {
    forgetTripKey();
    push("error", "This trip has ended. Start it again to share the position.");
  });

  useEffect(() => setRunning(!!live), [live]);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(id);
  }, []);

  const vehicles = trip?.vehicles ?? [];
  const v: TripVehicle | undefined = vehicles.find((x) => x.id === (live?.vehicleId ?? chosen)) ?? vehicles[0];
  const mine = !!v && live?.vehicleId === v.id;
  const nowMinutes = minutesOf(new Date(now).toTimeString().slice(0, 5)) ?? 0;
  const route: TripRoute | null = v ? pickRoute(v.plan, nowMinutes) : null;

  const onMap = useMemo<MapVehicle[]>(() => {
    if (!v?.position) return [];
    const age = Math.max(0, Math.round((now - new Date(v.position.recordedAt).getTime()) / 1000));
    const position = { ...v.position, accuracy: null, ageSeconds: age, status: v.position.isLive && age <= LIVE_WITHIN_SECONDS ? ("live" as const) : ("offline" as const) };
    const item: LiveVehicle = {
      vehicleId: v.id,
      number: v.number,
      registrationNumber: v.registrationNumber,
      type: "bus",
      routes: v.routes,
      driver: v.driver,
      position,
      speedLimitKmph: v.speedLimitKmph,
      today: { topSpeedKmph: 0, overCount: 0 },
      paused: live?.paused ?? null,
    };
    return [{ item, stamped: { position, at: now } }];
  }, [v, now, live?.paused]);

  if (!trip?.isDriver) return null;

  async function begin(vehicle: TripVehicle) {
    setProblem(null);
    setLocating(true);
    try {
      await readLocation(); // the school is never told a trip runs when this browser can send nothing
      const made = await start(vehicle.id).unwrap();
      rememberTripKey(vehicle.id, made.data.key);
      push("success", "Trip started");
    } catch (err) {
      setProblem(err instanceof Error ? err.message : (getApiError(err)?.message ?? "Could not start the trip. Please try again."));
    } finally {
      setLocating(false);
    }
  }

  async function resumeTrip() {
    setProblem(null);
    try {
      await resume().unwrap();
      push("success", "Trip resumed");
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not resume the trip. Please try again.");
    }
  }

  const status = !mine ? { tone: "neutral" as const, label: "Not started" } : live!.paused ? { tone: "warning" as const, label: `Paused: ${live!.paused.reason}` } : { tone: "success" as const, label: "Trip running" };
  const place = onMap[0]?.stamped.position;
  const stopped = v ? v.plan.filter((r) => r.stops.length > 0) : [];
  const eta = mine && route ? etaMinutes(route, nowMinutes) : null;
  const stops = route ? timeline(route, nowMinutes) : [];
  const nextStop = stops.find((s) => s.next);
  const nextIn = nextStop ? (minutesOf(nextStop.time) ?? 0) - nowMinutes : null;

  const endDialog = ending && (
    <ConfirmModal
      title="End trip"
      confirmLabel="End trip"
      icon={Square}
      onClose={() => setEnding(false)}
      onConfirm={async () => {
        await end().unwrap();
        forgetTripKey();
        push("success", "Trip ended");
      }}
    >
      <p className="text-sm">The school stops seeing this vehicle on the map.</p>
    </ConfirmModal>
  );

  // A trip that was running when the school switched this off can still be ended; everything else is greyed.
  if (off && live) {
    return (
      <section aria-label="My trip">
        <Card className="space-y-3 px-5 py-4">
          <p className="text-sm text-warning">Live tracking is turned off for your school. Your location is not shared. End the trip.</p>
          <Button variant="danger" className="h-12 px-5 text-base" onClick={() => setEnding(true)}>
            <Square className="size-5" aria-hidden />
            End trip
          </Button>
        </Card>
        {endDialog}
      </section>
    );
  }

  const panel = (
    <section aria-label="My trip" className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
            <Bus className="size-7" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="text-page-heading">{firstName ? `${hello(hour)}, ${firstName}!` : "My trip"}</h1>
            <p className="mt-0.5 text-sm text-foreground-muted">Live tracking and route details of your bus.</p>
          </div>
        </div>
        {v && (
          <div className="flex items-center gap-2">
            {vehicles.length > 1 ? (
              <Select aria-label="Bus" className="w-40" value={v.id} onChange={setChosen} options={vehicles.map((x) => ({ value: x.id, label: x.number }))} disabled={!!live} />
            ) : null}
            <Badge tone={status.tone} className="h-8 px-3 text-sm">
              <span className={cn("mr-1.5 size-2 rounded-full", mine && !live!.paused ? "bg-success" : mine ? "bg-warning" : "bg-foreground-muted")} aria-hidden />
              {mine && !live!.paused ? "Live tracking" : status.label}
            </Badge>
          </div>
        )}
      </header>

      {vehicles.length === 0 && <Card className="px-5 py-4 text-sm text-foreground-muted">{trip.message ?? "No vehicle has you as its driver yet."}</Card>}

      {v && (
        <>
          {v.from && (
            <p className="rounded-xl border border-primary/20 bg-primary-soft px-4 py-2.5 text-sm text-primary-deep">
              {v.from.name} gave you today&apos;s ride{v.from.reason ? `: ${v.from.reason}` : ""}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Figure icon={Bus} tone="primary" label={v.number} value={v.registrationNumber} />
            <Figure
              icon={MapPin}
              tone="success"
              label="Current location"
              value={!place ? "Not started" : place.status === "live" ? `Live${place.speedKmph != null ? ` · ${Math.round(place.speedKmph)} km/h` : ""}` : `Last seen ${agoLabel(place.ageSeconds)}`}
            />
            <Figure icon={RouteIcon} tone="purple" label="On route" value={route ? (route.from && route.to ? `${route.from} → ${route.to}` : route.name) : "No route"} />
            <Figure icon={Clock} tone="info" label="Due at school" value={eta != null ? inWords(eta) : stops.length ? clock(stops[stops.length - 1].time) || "—" : "—"} />
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="overflow-hidden lg:col-span-3">
              <h2 className="flex items-center gap-2 px-5 pt-4 text-base font-semibold">
                <MapPin className="size-5 text-primary" aria-hidden />
                Live bus location
              </h2>
              <div className="m-3 h-72 overflow-hidden rounded-xl border border-border bg-surface-muted">
                {onMap.length > 0 ? (
                  <LiveMap vehicles={onMap} liveWithinSeconds={LIVE_WITHIN_SECONDS} now={now} selectedId={v.id} onSelect={() => undefined} fitSignal={fitSignal} follow />
                ) : (
                  <p className="grid h-full place-items-center px-6 text-center text-sm text-foreground-muted">Start the trip and the bus shows here on the map.</p>
                )}
              </div>
            </Card>

            <Card className="space-y-4 px-5 py-4 lg:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <Bus className="size-5 text-primary" aria-hidden />
                  Bus details
                </h2>
                <Badge tone={status.tone}>{mine ? (live!.paused ? "Paused" : "Running") : "Ready"}</Badge>
              </div>
              <dl className="space-y-3 text-sm">
                <Detail icon={Bus} label="Bus no.">
                  {v.number}
                </Detail>
                <Detail icon={UserRound} label="Driver">
                  {v.driver.name}
                </Detail>
                <Detail icon={Phone} label="Mobile">
                  {v.driver.mobile}
                </Detail>
              </dl>
              <div className="flex items-center justify-between gap-3 rounded-xl bg-primary-soft px-4 py-3">
                <div className="min-w-0">
                  <p className="text-xs text-foreground-muted">Next stop</p>
                  <p className="truncate font-semibold">{nextStop?.name ?? "—"}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs text-foreground-muted">{nextStop ? "Due" : ""}</p>
                  <p className="font-bold text-primary">{nextStop ? (nextIn! > 0 ? inWords(nextIn!) : clock(nextStop.time)) : ""}</p>
                </div>
              </div>

              {mine ? (
                <div className="flex flex-wrap gap-2">
                  {live!.paused ? (
                    <Button className="h-12 flex-1 px-5 text-base" onClick={() => void resumeTrip()} loading={resuming.isLoading}>
                      <CirclePlay className="size-5" aria-hidden />
                      Resume trip
                    </Button>
                  ) : (
                    <Button variant="outline" className="h-12 flex-1 px-5 text-base" onClick={() => setPausing(true)}>
                      <CirclePause className="size-5" aria-hidden />
                      Pause trip
                    </Button>
                  )}
                  <Button variant="danger" className="h-12 flex-1 px-5 text-base" onClick={() => setEnding(true)}>
                    <Square className="size-5" aria-hidden />
                    End trip
                  </Button>
                </div>
              ) : (
                <Button className="h-12 w-full px-6 text-base" onClick={() => void begin(v)} loading={locating || starting.isLoading} disabled={!!live}>
                  <Play className="size-5" aria-hidden />
                  Start trip
                </Button>
              )}
              {mine && !tripKey && <p className="text-sm text-foreground-muted">This trip was started on another phone or computer; it shares the position from there.</p>}
              {mine && sending.problem && (
                <p role="alert" className="rounded-xl border border-warning-line bg-warning-soft p-3 text-sm text-warning">
                  {sending.problem}
                </p>
              )}
              {problem && (
                <p role="alert" className="rounded-xl border border-danger-line bg-danger-soft p-3 text-sm text-danger">
                  {problem}
                </p>
              )}
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="px-5 py-4 lg:col-span-3">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <RouteIcon className="size-5 text-primary" aria-hidden />
                Route details
              </h2>
              {stopped.length === 0 && <p className="mt-3 text-sm text-foreground-muted">No stops have been added to this bus&apos;s route yet.</p>}
              {stopped.map((r) => (
                <div key={r.name} className="mt-3">
                  {stopped.length > 1 && <p className="text-sm font-semibold">{r.name}</p>}
                  {r.afternoonStart && <p className="text-xs text-foreground-muted">Leaves school {clock(r.afternoonStart)}</p>}
                  <ol aria-label={`Stops of ${r.name}`} className="mt-2">
                    {timeline(r, nowMinutes).map((s, i, all) => (
                      <li key={`${s.name}-${i}`} className={cn("relative flex items-center gap-3 rounded-lg py-2 pl-1 pr-3", s.next && "bg-primary-soft")}>
                        {i < all.length - 1 && <span aria-hidden className="absolute left-[0.8125rem] top-1/2 h-full w-0.5 bg-border" />}
                        <span aria-hidden className={cn("relative z-10 grid size-6 shrink-0 place-items-center rounded-full bg-surface ring-2", s.kind === "start" ? "ring-success" : s.next ? "bg-primary text-white ring-primary" : s.kind === "end" ? "ring-foreground-muted" : "ring-foreground-muted/40")}>
                          {s.next && <Bus className="size-3.5" />}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-semibold">{s.name}</span>
                        {s.next && <Badge tone="primary">Next stop</Badge>}
                        <span className="shrink-0 text-sm text-foreground-muted">
                          {s.time ? (s.kind === "start" ? `Departure: ${clock(s.time)}` : s.kind === "end" ? `Arrival: ${clock(s.time)}` : clock(s.time)) : ""}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </Card>

            <Card className="px-5 py-4 lg:col-span-2">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <Users className="size-5 text-primary" aria-hidden />
                Students on this bus
              </h2>
              <p className="mt-4 text-stat-value">{v.students}</p>
              <p className="text-sm text-foreground-muted">{v.students === 1 ? "Student" : "Students"} placed on {v.plan.length > 1 ? "its routes" : "this route"}</p>
            </Card>
          </div>
        </>
      )}

      {pausing && <PauseDialog onClose={() => setPausing(false)} onPause={async (reason) => void (await pause(reason).unwrap(), push("success", "Trip paused"))} />}
      {endDialog}
    </section>
  );
  return off ? (
    <FeatureGate feature={off} className="block">
      {panel}
    </FeatureGate>
  ) : (
    panel
  );
}

const FIGURE_TONES = { primary: "bg-primary-soft text-primary", success: "bg-success-soft text-success", purple: "bg-info-soft text-info", info: "bg-primary-soft text-primary" } as const;

/** One of the four figures along the top: a coloured icon square, what it is, and its value. */
function Figure({ icon: Icon, tone, label, value }: { icon: typeof Bus; tone: keyof typeof FIGURE_TONES; label: string; value: string }) {
  return (
    <Card className="flex items-center gap-4 px-4 py-3.5">
      <span className={cn("grid size-12 shrink-0 place-items-center rounded-xl", FIGURE_TONES[tone])}>
        <Icon className="size-6" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm text-foreground-muted">{label}</p>
        <p className="truncate text-base font-bold text-foreground">{value}</p>
      </div>
    </Card>
  );
}

function Detail({ icon: Icon, label, children }: { icon: typeof Bus; label: string; children: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-muted text-foreground-muted">
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0">
        <dt className="text-xs text-foreground-muted">{label}</dt>
        <dd className="truncate font-bold text-foreground">{children}</dd>
      </div>
    </div>
  );
}

/** Why the bus stops on the way: needed (the school is told it). */
function PauseDialog({ onClose, onPause }: { onClose: () => void; onPause: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setProblem(null);
    if (!reason.trim()) {
      setError("Say why you are stopping");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onPause(reason.trim());
      onClose();
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not pause the trip. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppModal
      title="Pause trip"
      icon={CirclePause}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={busy}>
            Pause trip
          </Button>
        </>
      }
    >
      <Field id="pause-reason" label="Reason" error={error ?? undefined}>
        <Input id="pause-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Puncture, traffic jam" />
      </Field>
      <ModalError message={problem} />
    </AppModal>
  );
}
