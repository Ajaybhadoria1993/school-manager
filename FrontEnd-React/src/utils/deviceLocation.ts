import type { DeviceSpot } from "../types/location";

/** Good enough to stop looking: a phone's GPS outdoors. */
const GOOD_METRES = 20;
/** After the first answer, how long to wait for a better one. */
const SETTLE_MS = 8000;

export const BLOCKED_LOCATION = "Location is blocked. Allow location for this site in your browser, then try again.";

/**
 * The device's position, as exact as it gets. The first answer is often rough (Wi-Fi), so it keeps listening for a few seconds and gives the
 * most accurate one. Returns a function that gives up.
 */
export function watchSpot(found: (spot: DeviceSpot) => void, failed: (blocked: boolean) => void): () => void {
  const geo = navigator.geolocation;
  let best: GeolocationPosition | null = null;
  let settle: ReturnType<typeof setTimeout> | undefined;
  let done = false;
  // Held in an object: `end` can run before the number is known.
  const watch: { id?: number } = {};
  const end = () => {
    done = true;
    clearTimeout(settle);
    if (watch.id !== undefined) geo.clearWatch(watch.id);
  };
  const finish = () => {
    if (done || !best) return;
    end();
    found({ latitude: best.coords.latitude, longitude: best.coords.longitude, accuracy: best.coords.accuracy });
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
      failed(failure.code === failure.PERMISSION_DENIED);
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
  );
  // An answer that came at once, before the number was set.
  if (done) geo.clearWatch(watch.id);
  return end;
}

/** Where the device is, once; the error's words say what to do. */
export function readSpot(): Promise<DeviceSpot> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This browser cannot find your location. Use the app on your phone."));
    watchSpot(resolve, (blocked) => reject(new Error(blocked ? BLOCKED_LOCATION : "Could not find your location. Turn on Location and try again.")));
  });
}
