import { useCallback, useEffect, useRef, useState } from "react";
import type { GeoPoint } from "../../types/location";

/** Good enough to stop looking: a phone's GPS outdoors. */
const GOOD_METRES = 20;
/** After the first answer, how long to wait for a better one. */
const SETTLE_MS = 8000;

/**
 * "Use my location": the device's position, as exact as it gets. The first answer is often rough (Wi-Fi), so it keeps listening for a few
 * seconds and takes the most accurate one. `onFix` also gets how many metres it may be out.
 */
export function useMyLocation(onFix: (point: GeoPoint, accuracy: number) => void) {
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef<() => void>(undefined);
  const report = useRef(onFix);
  useEffect(() => {
    report.current = onFix;
  });
  useEffect(() => () => stop.current?.(), []);

  const locate = useCallback(() => {
    const geo = navigator.geolocation;
    if (!geo) {
      setError("This browser cannot find your location. Search for your school instead.");
      return;
    }
    stop.current?.();
    setError(null);
    setLocating(true);
    let best: GeolocationPosition | null = null;
    let settle: ReturnType<typeof setTimeout> | undefined;
    // Held in an object: `end` can run before the number is known.
    const watch: { id?: number } = {};
    let done = false;
    const end = () => {
      done = true;
      clearTimeout(settle);
      if (watch.id !== undefined) geo.clearWatch(watch.id);
    };
    const finish = () => {
      if (done) return;
      end();
      setLocating(false);
      if (best) report.current({ lat: best.coords.latitude, lng: best.coords.longitude }, best.coords.accuracy);
    };
    watch.id = geo.watchPosition(
      (position) => {
        if (done) return;
        if (!best || position.coords.accuracy < best.coords.accuracy) best = position;
        if (position.coords.accuracy <= GOOD_METRES) finish();
        else settle ??= setTimeout(finish, SETTLE_MS);
      },
      (failure) => {
        if (done) return;
        if (best) return finish();
        end();
        setLocating(false);
        setError(
          failure.code === failure.PERMISSION_DENIED
            ? "Location is blocked. Allow location for this site in your browser, then try again."
            : "Could not find your location. Search for your school, or tap the map."
        );
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    );
    // An answer that came at once, before the number was set.
    if (done) geo.clearWatch(watch.id);
    stop.current = end;
  }, []);

  return { locate, locating, error };
}
