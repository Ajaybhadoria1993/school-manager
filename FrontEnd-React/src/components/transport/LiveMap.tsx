import { lazy, Suspense, useCallback, useState } from "react";
import { GOOGLE_MAPS_KEY, mapProviderOf } from "./mapConfig";
import type { LiveMapProps } from "./liveMapTypes";

export type { LiveMapProps, MapVehicle } from "./liveMapTypes";

// Only the map that is used is downloaded.
const GoogleLiveMap = lazy(() => import("./GoogleLiveMap").then((m) => ({ default: m.GoogleLiveMap })));
const LeafletLiveMap = lazy(() => import("./LeafletLiveMap").then((m) => ({ default: m.LeafletLiveMap })));

/**
 * The live map. Google Maps when VITE_GOOGLE_MAPS_API_KEY is set; otherwise, or when Google refuses the key (wrong key, billing off, address not
 * allowed), the Leaflet map on OpenStreetMap-style tiles, so the page never shows a grey box. Both take the same props.
 */
export function LiveMap(props: LiveMapProps) {
  const [googleFailed, setGoogleFailed] = useState(false);
  const fail = useCallback(() => setGoogleFailed(true), []);
  const google = mapProviderOf(GOOGLE_MAPS_KEY, googleFailed) === "google";

  return (
    <Suspense fallback={<div className="grid h-full min-h-[22rem] w-full place-items-center text-sm text-foreground-muted">Loading map…</div>}>
      {google ? <GoogleLiveMap {...props} apiKey={GOOGLE_MAPS_KEY} onFail={fail} /> : <LeafletLiveMap {...props} />}
    </Suspense>
  );
}
