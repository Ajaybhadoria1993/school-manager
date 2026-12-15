import { lazy, Suspense, useCallback, useState } from "react";
import { GOOGLE_MAPS_KEY } from "./mapConfig";
import type { LiveMapProps } from "./liveMapTypes";

export type { LiveMapProps, MapVehicle } from "./liveMapTypes";

const GoogleLiveMap = lazy(() => import("./GoogleLiveMap").then((m) => ({ default: m.GoogleLiveMap })));

function Notice({ children }: { children: string }) {
  return <div className="grid h-full min-h-[22rem] w-full place-items-center p-6 text-center text-sm text-foreground-muted">{children}</div>;
}

/**
 * The live map, on Google Maps only (VITE_GOOGLE_MAPS_API_KEY). With no key, or when Google refuses it (wrong key, billing off, address not
 * allowed), the page says so instead of drawing another map; the vehicle list beside it still works.
 */
export function LiveMap(props: LiveMapProps) {
  const [failed, setFailed] = useState(false);
  const fail = useCallback(() => setFailed(true), []);

  if (GOOGLE_MAPS_KEY === "") return <Notice>The map is not set up yet. Ask your administrator to add the Google Maps key.</Notice>;
  if (failed) return <Notice>Google Maps could not load. Check the Google Maps key and billing, then reload the page.</Notice>;

  return (
    <Suspense fallback={<Notice>Loading map…</Notice>}>
      <GoogleLiveMap {...props} apiKey={GOOGLE_MAPS_KEY} onFail={fail} />
    </Suspense>
  );
}
