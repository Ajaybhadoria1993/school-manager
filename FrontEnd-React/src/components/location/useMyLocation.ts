import { useCallback, useEffect, useRef, useState } from "react";
import type { GeoPoint } from "../../types/location";
import { BLOCKED_LOCATION, watchSpot } from "../../utils/deviceLocation";

/** "Use my location": the device's position, as exact as it gets. `onFix` also gets how many metres it may be out. */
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
    if (!navigator.geolocation) {
      setError("This browser cannot find your location. Search for your school instead.");
      return;
    }
    stop.current?.();
    setError(null);
    setLocating(true);
    stop.current = watchSpot(
      (spot) => {
        setLocating(false);
        report.current({ lat: spot.latitude, lng: spot.longitude }, spot.accuracy);
      },
      (blocked) => {
        setLocating(false);
        setError(blocked ? BLOCKED_LOCATION : "Could not find your location. Search for your school, or tap the map.");
      }
    );
  }, []);

  return { locate, locating, error };
}
