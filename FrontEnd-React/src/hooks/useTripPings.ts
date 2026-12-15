import { useEffect, useRef, useState } from "react";
import { useDriverPingMutation } from "../redux/api/transportApi";
import { getApiError } from "../utils/apiErrors";
import { headingOf, kmhOf } from "../utils/tracking";

/** The newest position is sent this often while the trip runs. */
const SEND_EVERY_MS = 5_000;
/** A reading older than this is not sent (the signal was lost): the school then sees the vehicle go quiet instead of a stale dot. */
const FRESH_FOR_MS = 30_000;

interface Fix {
  lat: number;
  lng: number;
  speedKmph: number | null;
  heading: number | null;
  accuracy: number | null;
  at: number;
}

/**
 * While a trip runs on this browser (`tripKey` is the key the server gave when it started), reads the location and sends it to the school's live map
 * every few seconds, and keeps the screen awake. A paused trip keeps sending (the bus is still seen where it stands). `onRefused` is called when the
 * server no longer accepts the key (the trip was ended elsewhere).
 */
export function useTripPings(tripKey: string | null, onRefused: () => void) {
  const [sendPing] = useDriverPingMutation();
  const [problem, setProblem] = useState<string | null>(null);
  const latest = useRef<Fix | null>(null);
  const sending = useRef(false);
  const refused = useRef(onRefused);
  refused.current = onRefused;

  useEffect(() => {
    if (!tripKey || typeof navigator === "undefined" || !navigator.geolocation) return;
    let cancelled = false;
    let wakeLock: WakeLockSentinel | null = null;

    const send = async () => {
      const f = latest.current;
      if (!f || Date.now() - f.at > FRESH_FOR_MS || sending.current) return;
      sending.current = true;
      try {
        await sendPing({ link: tripKey, position: { lat: f.lat, lng: f.lng, speedKmph: f.speedKmph, heading: f.heading, accuracy: f.accuracy } }).unwrap();
        if (!cancelled) setProblem(null);
      } catch (err) {
        if (cancelled) return;
        const error = getApiError(err);
        if (error?.status === 401) refused.current();
        // A position the server did not accept says why (too far from the last one, for instance); no answer at all means no internet.
        else if (error?.status && error.status >= 400 && error.status < 500) setProblem(error.message);
        else setProblem("No internet, or the school's server is not answering. Still trying.");
      } finally {
        sending.current = false;
      }
    };

    const watch = navigator.geolocation.watchPosition(
      (p) => {
        const speedKmph = kmhOf(p.coords.speed);
        const first = latest.current === null;
        latest.current = { lat: p.coords.latitude, lng: p.coords.longitude, speedKmph, heading: headingOf(p.coords.heading, speedKmph), accuracy: Number.isFinite(p.coords.accuracy) ? Math.round(p.coords.accuracy) : null, at: Date.now() };
        if (first) void send();
      },
      (err) => setProblem(err.code === err.PERMISSION_DENIED ? "Location is blocked. Allow location for this page in the browser settings." : "Waiting for a GPS signal. Move to an open place if this stays."),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
    const timer = setInterval(() => void send(), SEND_EVERY_MS);
    const keepAwake = async () => {
      try {
        wakeLock = (await navigator.wakeLock?.request("screen")) ?? null;
      } catch {
        wakeLock = null;
      }
    };
    const onVisible = () => document.visibilityState === "visible" && void keepAwake();
    void keepAwake();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      void wakeLock?.release().catch(() => undefined);
      latest.current = null;
    };
  }, [tripKey, sendPing]);

  return { problem };
}
