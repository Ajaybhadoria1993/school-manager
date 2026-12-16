import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { LocateFixed, MapPin } from "lucide-react";
import { Button } from "../ui/Button";
import { GOOGLE_MAPS_KEY } from "../transport/mapConfig";
import type { AddressValues, GeoPoint, GooglePart, LocationValues } from "../../types/location";
import { addressFromParts, mapsLink, mergeAddress, readPoint } from "../../utils/placeAddress";
import { useMyLocation } from "./useMyLocation";

const GooglePlacePicker = lazy(() => import("./GooglePlacePicker").then((m) => ({ default: m.GooglePlacePicker })));

/** Past this the pin is only a neighbourhood: usual on a computer with no GPS. */
const ROUGH_METRES = 100;

function Note({ children }: { children: string }) {
  return <div className="grid h-40 w-full place-items-center rounded-xl border border-dashed border-border p-4 text-center text-sm text-foreground-muted">{children}</div>;
}

/**
 * Where a school (or a branch) is: the map with its search box and "Use my location" beside the address boxes (`children`), stacked when
 * there is no room. Choosing a place puts the pin and fills the boxes. Without a Google Maps key, or when Google refuses it, "Use my
 * location" still saves the exact spot and the address is typed.
 */
export function SchoolLocation({ id, values, onPatch, children }: { id: string; values: LocationValues; onPatch: (patch: Partial<LocationValues>) => void; children: ReactNode }) {
  const point = readPoint(values.latitude, values.longitude);
  // Answers from Google and the device arrive later: they must see the boxes as they are then.
  const latest = useRef({ values, onPatch });
  useEffect(() => {
    latest.current = { values, onPatch };
  });
  /** What the map itself wrote in the boxes: that may be changed by the next place; words typed by hand may not be, by a moved pin. */
  const auto = useRef<Partial<AddressValues>>({});
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [gps, setGps] = useState<{ point: GeoPoint; n: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const fail = useCallback(() => setFailed(true), []);

  const setPoint = useCallback((at: GeoPoint) => {
    setAccuracy(null);
    latest.current.onPatch({ latitude: at.lat.toFixed(7), longitude: at.lng.toFixed(7) });
  }, []);
  const found = useCallback((parts: GooglePart[], replace: boolean) => {
    const next = mergeAddress(latest.current.values, addressFromParts(parts), auto.current, replace);
    auto.current = next.auto;
    if (Object.keys(next.patch).length > 0) latest.current.onPatch(next.patch);
  }, []);

  /** A place from the search box: one change with the pin and the address, so neither writes over the other. */
  const chosen = useCallback((at: GeoPoint, parts: GooglePart[]) => {
    setAccuracy(null);
    const next = mergeAddress(latest.current.values, addressFromParts(parts), auto.current, true);
    auto.current = next.auto;
    latest.current.onPatch({ ...next.patch, latitude: at.lat.toFixed(7), longitude: at.lng.toFixed(7) });
  }, []);

  const { locate, locating, error } = useMyLocation((at, metres) => {
    setPoint(at);
    setAccuracy(Math.round(metres));
    setGps((g) => ({ point: at, n: (g?.n ?? 0) + 1 }));
  });

  const locateButton = (
    <Button type="button" onClick={locate} loading={locating} className="h-11 shrink-0 rounded-xl">
      {!locating && <LocateFixed className="size-4" aria-hidden />}
      {locating ? "Finding you…" : "Use my location"}
    </Button>
  );
  const withoutMap = (message: string) => (
    <>
      <div className="flex">{locateButton}</div>
      <Note>{message}</Note>
    </>
  );

  return (
    <div className="@container">
      <div className="grid gap-6 @3xl:grid-cols-2">
        <div className="@container flex min-w-0 flex-col gap-2">
          {GOOGLE_MAPS_KEY === "" ? (
            withoutMap("The map is not set up yet. You can still save your exact spot with \"Use my location\" and type the address.")
          ) : failed ? (
            withoutMap("Google Maps could not load. \"Use my location\" still saves your exact spot; type the address.")
          ) : (
            <Suspense fallback={<Note>Loading map…</Note>}>
              <GooglePlacePicker id={id} point={point} gps={gps} onPoint={setPoint} onChosen={chosen} onFound={found} onFail={fail} locateButton={locateButton} />
            </Suspense>
          )}
          {error && (
            <p role="alert" className="text-xs font-medium text-danger">
              {error}
            </p>
          )}
          <div role="status" className="space-y-1 text-xs text-foreground-muted">
            {point ? (
              <>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <MapPin className="size-3.5 shrink-0 text-success" aria-hidden />
                  <span className="font-semibold text-foreground">
                    Pin set: {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
                  </span>
                  <a href={mapsLink(point)} target="_blank" rel="noreferrer" className="font-semibold text-primary underline">
                    Check in Google Maps
                  </a>
                  <button
                    type="button"
                    className="font-semibold text-danger underline"
                    onClick={() => {
                      setAccuracy(null);
                      onPatch({ latitude: "", longitude: "" });
                    }}
                  >
                    Remove pin
                  </button>
                </p>
                <p>Teachers and staff can mark attendance only within 50 m of this pin.</p>
                {accuracy !== null && accuracy <= ROUGH_METRES && <p>Found to within about {accuracy} m. Drag the pin if it is not on your school.</p>}
                {accuracy !== null && accuracy > ROUGH_METRES && (
                  <p className="font-medium text-warning">
                    This is only accurate to about {accuracy} m (usual on a computer). Drag the pin to your school&apos;s gate, or use a phone while at school.
                  </p>
                )}
              </>
            ) : (
              <p>Search for your school, use your location while at school, or tap the map. The pin saves the exact spot.</p>
            )}
          </div>
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
