import { useEffect, useMemo, useState } from "react";
import { Bus, MapPin, Phone, Route as RouteIcon } from "lucide-react";
import { useGetMyBusQuery } from "../../redux/api/transportApi";
import type { LiveVehicle } from "../../types";
import { clock } from "../../utils/transport";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";
import { LiveMap, type MapVehicle } from "./LiveMap";

/** A reading older than this is shown as offline (the server only says a bus is live while it is fresh). */
const LIVE_WITHIN_SECONDS = 120;
const REFRESH_MS = 10_000;

const ago = (seconds: number): string => {
  if (seconds < 90) return "a moment ago";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} hour${hours === 1 ? "" : "s"} ago` : "more than a day ago";
};

/**
 * My bus (2026-12-15, owner): what a teacher or a staff member who rides a school bus sees when they sign in: the bus the school gave them, its
 * driver, the route's stops with their times, and the bus on the map while it is live. Read again every few seconds while the page is open.
 * Nothing is shown to a person who has no bus.
 */
export function MyBusPanel() {
  const { data, isLoading } = useGetMyBusQuery(undefined, { pollingInterval: REFRESH_MS });
  const bus = data?.data;
  const [now, setNow] = useState(() => Date.now());
  const [received, setReceived] = useState(() => Date.now());
  const [fitSignal] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(id);
  }, []);
  // The moment this page learned of the position, so its age keeps counting between reads.
  useEffect(() => setReceived(Date.now()), [data]);

  const onMap = useMemo<MapVehicle[]>(() => {
    const live = bus?.tracking?.live;
    if (!bus || !live) return [];
    const age = Math.max(0, live.ageSeconds + Math.round((now - received) / 1000));
    const position = { ...live, accuracy: null, ageSeconds: age, status: age <= LIVE_WITHIN_SECONDS ? ("live" as const) : ("offline" as const) };
    const item: LiveVehicle = {
      vehicleId: "my-bus",
      number: bus.vehicle?.number ?? "Bus",
      registrationNumber: bus.vehicle?.registrationNumber ?? "",
      type: "bus",
      routes: bus.route ? [bus.route.name] : [],
      driver: bus.driver ?? null,
      position,
      speedLimitKmph: 0,
      today: { topSpeedKmph: 0, overCount: 0 },
      paused: null,
    };
    return [{ item, stamped: { position, at: received } }];
  }, [bus, now, received]);

  if (isLoading) return <Skeleton className="h-72 rounded-2xl" />;
  if (!bus?.assigned || !bus.route) {
    return (
      <Card className="flex flex-col items-center gap-2 px-6 py-12 text-center">
        <Bus className="size-8 text-foreground-muted" aria-hidden />
        <p className="font-semibold">No school bus has been given to you</p>
        <p className="text-sm text-foreground-muted">When the school gives you a bus, you will see where it is here.</p>
      </Card>
    );
  }

  const tracking = bus.tracking;
  const live = onMap.length > 0 && onMap[0].stamped.position.status === "live";
  const status = !tracking?.enabled
    ? "Tracking is not on for this bus"
    : live
      ? bus.tracking?.paused
        ? `Standing: ${bus.tracking.paused.reason || "the driver has paused the trip"}`
        : onMap[0].stamped.position.speedKmph != null
          ? `Live now · ${Math.round(onMap[0].stamped.position.speedKmph)} km/h`
          : "Live now"
      : tracking.lastSeenSeconds != null
        ? `Not on the road now · last seen ${ago(tracking.lastSeenSeconds)}`
        : "Not on the road now";

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <Card className="overflow-hidden p-0 lg:col-span-3">
        <h2 className="flex items-center gap-2 px-5 pt-4 text-base font-semibold">
          <MapPin className="size-5 text-primary" aria-hidden />
          Where the bus is
        </h2>
        <p role="status" className="px-5 pb-2 text-sm font-semibold text-foreground-secondary">
          {status}
        </p>
        <div className="m-3 h-72 overflow-hidden rounded-xl border border-border bg-surface-muted">
          {onMap.length > 0 ? (
            <LiveMap vehicles={onMap} liveWithinSeconds={LIVE_WITHIN_SECONDS} now={now} selectedId="my-bus" onSelect={() => undefined} fitSignal={fitSignal} follow />
          ) : (
            <p className="grid h-full place-items-center px-6 text-center text-sm text-foreground-muted">The bus shows here on the map while it is on the road.</p>
          )}
        </div>
      </Card>

      <Card className="space-y-4 px-5 py-4 lg:col-span-2">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Bus className="size-5 text-primary" aria-hidden />
          Bus details
        </h2>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-foreground-muted">Bus</dt>
            <dd className="font-semibold">{bus.vehicle ? `${bus.vehicle.number} · ${bus.vehicle.registrationNumber}` : "Not given yet"}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-foreground-muted">Route</dt>
            <dd className="text-right font-semibold">{bus.route.name}</dd>
          </div>
          {bus.route.afternoonStart && (
            <div className="flex justify-between gap-3">
              <dt className="text-foreground-muted">Leaves school</dt>
              <dd className="font-semibold">{clock(bus.route.afternoonStart)}</dd>
            </div>
          )}
          {bus.driver && (
            <div className="flex items-center justify-between gap-3">
              <dt className="text-foreground-muted">Driver</dt>
              <dd className="flex items-center gap-2 font-semibold">
                {bus.driver.name}
                <a href={`tel:${bus.driver.mobile}`} aria-label={`Call ${bus.driver.name}`} className="inline-flex size-8 items-center justify-center rounded-full bg-success-soft text-success">
                  <Phone className="size-4" aria-hidden />
                </a>
              </dd>
            </div>
          )}
          {bus.attendant && (
            <div className="flex justify-between gap-3">
              <dt className="text-foreground-muted">Attendant</dt>
              <dd className="font-semibold">{bus.attendant.name}</dd>
            </div>
          )}
        </dl>

        {bus.route.stops.length > 0 && (
          <section aria-label="Stops">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-bold">
              <RouteIcon className="size-4 text-primary" aria-hidden />
              Stops
            </h3>
            <ol className="space-y-2">
              {bus.route.stops.map((s, i) => (
                <li key={`${i}-${s.name}`} className="flex items-center gap-3 text-sm">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{s.name}</span>
                  <span className="shrink-0 text-xs text-foreground-secondary">{[s.pickupTime && clock(s.pickupTime), s.dropTime && `drop ${clock(s.dropTime)}`].filter(Boolean).join(" · ")}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </Card>
    </div>
  );
}
