/** Which map the live-tracking page draws, and the small pure helpers the Google map needs. */

/** Browser key for the Maps JavaScript API (restrict it to this site's address in the Google Cloud console). Empty = use the Leaflet fallback. */
export const GOOGLE_MAPS_KEY: string = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? "").trim();

/**
 * A Cloud-based Map ID (free to make in the Google Cloud console). Pins need one; "DEMO_MAP_ID" works for trying things out but Google
 * can switch it off, so set a real one for a school.
 */
export const GOOGLE_MAP_ID: string = (import.meta.env.VITE_GOOGLE_MAP_ID ?? "").trim() || "DEMO_MAP_ID";

export type MapProvider = "google" | "leaflet";

/** Google when there is a key and Google has not refused it (wrong key, billing off, address not allowed); otherwise the Leaflet fallback. */
export function mapProviderOf(key: string, googleFailed: boolean): MapProvider {
  return key.trim() !== "" && !googleFailed ? "google" : "leaflet";
}

export interface LatLng {
  lat: number;
  lng: number;
}

/** How long a pin takes to glide to a new position. The phone reports every few seconds, so this makes the bus move instead of jump. */
export const GLIDE_MS = 1000;

/** The point `t` of the way (0 to 1, clamped) from one position to the next, in a straight line (a few metres: the earth's curve does not matter). */
export function glide(from: LatLng, to: LatLng, t: number): LatLng {
  const k = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 1));
  return { lat: from.lat + (to.lat - from.lat) * k, lng: from.lng + (to.lng - from.lng) * k };
}
