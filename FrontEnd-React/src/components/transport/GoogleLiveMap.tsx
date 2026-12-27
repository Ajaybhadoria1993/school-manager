import { useEffect, useRef, useState } from "react";
import { AdvancedMarker, APIProvider, InfoWindow, Map as GoogleMap, RenderingType, useMap } from "@vis.gl/react-google-maps";
import "./liveMap.css";
import { agoLabel, standing, tooFast } from "../../utils/tracking";
import { GLIDE_MS, GOOGLE_MAP_ID, glide, type LatLng } from "./mapConfig";
import type { LiveMapProps, MapVehicle } from "./liveMapTypes";

/** Where the map opens when nothing has reported yet: the middle of India, zoomed out. */
const INDIA: LatLng = { lat: 22.5, lng: 79 };

interface GoogleProps extends LiveMapProps {
  apiKey: string;
  /** Called when Google cannot be used (the script did not load, or the key was refused): the page shows that the map is unavailable. */
  onFail: () => void;
}

/** Google calls this global when the key is wrong, not allowed for this address, or billing is off. */
type AuthWindow = Window & { gm_authFailure?: () => void };

/** Moves the map to the chosen vehicle, and fits all of them the first time there are any (or when asked). */
function Camera({ vehicles, selectedId, fitSignal, follow }: Pick<LiveMapProps, "vehicles" | "selectedId" | "fitSignal"> & { follow: boolean }) {
  const map = useMap();
  const first = vehicles.length > 0;

  useEffect(() => {
    if (!map || !first) return;
    if (vehicles.length === 1) {
      const p = vehicles[0].stamped.position;
      map.setCenter({ lat: p.lat, lng: p.lng });
      map.setZoom(15);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    vehicles.forEach((v) => bounds.extend({ lat: v.stamped.position.lat, lng: v.stamped.position.lng }));
    map.fitBounds(bounds, 50);
    // Do not zoom in closer than street level when the vehicles are close together.
    const once = google.maps.event.addListenerOnce(map, "idle", () => {
      if ((map.getZoom() ?? 0) > 16) map.setZoom(16);
    });
    return () => once.remove();
    // Only when the first vehicle appears or the person asks (the Fit button): never while vehicles move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, fitSignal, map]);

  // A parent follows one bus: when it drives out of the picture the map goes after it (the school's map stays where the person left it).
  const lead = follow ? vehicles[0]?.stamped.position : undefined;
  useEffect(() => {
    if (!map || !lead) return;
    const point = { lat: lead.lat, lng: lead.lng };
    if (!map.getBounds()?.contains(point)) map.panTo(point);
  }, [lead?.lat, lead?.lng, map]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!map) return;
    const chosen = vehicles.find((v) => v.item.vehicleId === selectedId);
    if (!chosen) return;
    map.panTo({ lat: chosen.stamped.position.lat, lng: chosen.stamped.position.lng });
    if ((map.getZoom() ?? 0) < 15) map.setZoom(15);
    // Only when the choice changes, not on every position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, map]);

  return null;
}

/** The position to draw: it glides from the last one to each new one, so the bus moves instead of jumping. Nothing moves for a person who asked for less motion. */
function useGliding(target: LatLng): LatLng {
  const [shown, setShown] = useState<LatLng>(target);
  const current = useRef<LatLng>(target);
  useEffect(() => {
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const origin = current.current;
    const start = performance.now();
    let frame = 0;
    const tick = (at: number) => {
      const t = reduced ? 1 : (at - start) / GLIDE_MS;
      current.current = glide(origin, target, t);
      setShown(current.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target.lat, target.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  return shown;
}

/** One bus: the pin (a coloured disc with an arrow to its heading and its number under it), and its details while it is the chosen one. */
function VehiclePin({ vehicle, liveWithinSeconds, now, selected, popupOpen, onPick, onClosePopup }: { vehicle: MapVehicle; liveWithinSeconds: number; now: number; selected: boolean; popupOpen: boolean; onPick: () => void; onClosePopup: () => void }) {
  const { item, stamped } = vehicle;
  const p = stamped.position;
  const at = useGliding({ lat: p.lat, lng: p.lng });
  const { status, ageSeconds } = standing(stamped, liveWithinSeconds, now);
  const live = status === "live";
  const fast = tooFast(status, p.speedKmph, item.speedLimitKmph);
  const colour = fast ? "var(--color-danger)" : live ? "var(--color-success)" : "var(--color-foreground-muted)";

  return (
    <>
      {/* The anchor is the middle of the disc (15px down), not of the number under it. */}
      <AdvancedMarker position={at} title={item.number} onClick={onPick} anchorLeft="-50%" anchorTop="-15px" zIndex={selected ? 10 : 1}>
        <div className={`bus-marker${selected ? " bus-marker-selected" : ""}`} style={{ width: 48 }}>
          <span className="bus-pin" style={{ background: colour }}>
            {p.heading != null && <span className="bus-arrow" style={{ transform: `rotate(${p.heading}deg)` }} />}
            <span className="bus-dot" />
          </span>
          <span className="bus-label">{item.number}</span>
        </div>
      </AdvancedMarker>
      {popupOpen && (
        <InfoWindow position={at} pixelOffset={[0, -22]} shouldFocus={false} onCloseClick={onClosePopup}>
          <div className="space-y-0.5 text-sm text-neutral-900">
            <p className="font-bold">{item.number}</p>
            <p className="text-xs text-neutral-600">{item.registrationNumber}</p>
            <p>
              {live ? "Live" : "Offline"}, {agoLabel(ageSeconds)}
            </p>
            <p className={fast ? "font-bold text-danger" : undefined}>
              Speed: {p.speedKmph == null ? "not known" : `${Math.round(p.speedKmph)} km/h`} (limit {item.speedLimitKmph})
            </p>
            {item.driver && (
              <p>
                Driver: {item.driver.name} ({item.driver.mobile})
              </p>
            )}
            {item.routes.length > 0 && <p>Route: {item.routes.join(", ")}</p>}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

/** The live map on Google Maps: every vehicle that has reported, gliding as each new position arrives. */
export function GoogleLiveMap({ apiKey, onFail, vehicles, liveWithinSeconds, now, selectedId, onSelect, fitSignal, follow = false }: GoogleProps) {
  // The vehicle whose details the person closed: they stay closed until another is chosen, or the same pin is tapped again.
  const [closedFor, setClosedFor] = useState<string | null>(null);

  useEffect(() => {
    const w = window as AuthWindow;
    w.gm_authFailure = onFail;
    return () => {
      if (w.gm_authFailure === onFail) delete w.gm_authFailure;
    };
  }, [onFail]);

  return (
    <div className="h-full min-h-[22rem] w-full overflow-hidden rounded-[var(--radius-card)]" role="region" aria-label="Map of the school's vehicles">
      <APIProvider apiKey={apiKey} region="IN" language="en" onError={onFail}>
        <GoogleMap
          mapId={GOOGLE_MAP_ID}
          // Pictures, not vector: vector drew no place or road names at all (docs/maps.md).
          renderingType={RenderingType.RASTER}
          defaultCenter={INDIA}
          defaultZoom={5}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl
          fullscreenControl={false}
          style={{ width: "100%", height: "100%" }}
        >
          <Camera vehicles={vehicles} selectedId={selectedId} fitSignal={fitSignal} follow={follow} />
          {vehicles.map((v) => {
            const id = v.item.vehicleId;
            return (
              <VehiclePin
                key={id}
                vehicle={v}
                liveWithinSeconds={liveWithinSeconds}
                now={now}
                selected={id === selectedId}
                popupOpen={id === selectedId && closedFor !== id}
                onPick={() => {
                  setClosedFor(null);
                  onSelect(id);
                }}
                onClosePopup={() => setClosedFor(id)}
              />
            );
          })}
        </GoogleMap>
      </APIProvider>
    </div>
  );
}
