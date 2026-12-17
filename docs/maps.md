# Maps (live bus tracking and the school's location)

The live map (website: Transport > Live tracking; parent app: School bus; staff app: More > My bus) runs on **Google Maps only**. There is no other map. With no key, or if
Google refuses the key (wrong key, billing off, address not allowed), the map area says the map is unavailable (the website's vehicle list
and the parent app's other screens keep working), so set the key and Map ID before deploying.

Where the bus is comes from the driver's phone GPS, not from the map. The map only draws it. (The backend already refuses a position that
jumps impossibly far and stores each fix's `accuracy`: `tracking.service.ts`.)

## The school's location

Onboarding (School Details, one per branch), Settings > School details and Add a branch show a map beside the address boxes: search with
suggestions (Places API (New)), "Use my location", tap or drag the pin; the address boxes are filled from the place (Places / Geocoding API).
The exact spot is saved as `address.latitude` and `address.longitude` (optional). With no key, or a refused one, "Use my location" still
saves the pin and the address is typed. It needs the same key, Map ID and APIs as below. The browser gives the location only on `https` (or
localhost), and a computer without GPS may be hundreds of metres out (the form says so).

Files: `FrontEnd-React/src/components/location/` (`SchoolLocation.tsx`, `GooglePlacePicker.tsx`, `useMyLocation.ts`),
`src/utils/placeAddress.ts` (Google's address parts to the form's boxes).

## One-time setup (Google Cloud console)

1. Make a project and **turn on billing** (the free monthly allowance still applies; billing must be on for the map to load).
2. APIs & Services > Library: turn on **Maps JavaScript API**.
3. Google Maps Platform > Map Management > **Create map ID** (type: JavaScript, Vector or Raster). Copy its ID.
4. APIs & Services > Credentials > **Create API key**, then edit it:
   - Application restriction: **Websites** (HTTP referrers) with `https://educentrex.in/*` (and `https://test.educentrex.in/*` for the test server). The parent app's map is a web view that
     identifies itself as the school server (`SERVER_ORIGIN`), so the same restriction covers both.
   - API restriction: only what bus tracking and staff attendance location need from a browser: **Maps JavaScript API** (the map),
     **Geocoding API** (address to a point, for stops and the school's place), **Places API (New)** (address search) and **Routes API**
     (bus ETA). Nothing else (Street View, Solar, Weather ... are off). The live key was set this way on 2026-12-15.
   - Phones' own GPS (driver trip, staff attendance) needs no Maps API. A call from the backend (for example Roads API to snap a point to the
     road) needs a separate key restricted by the server's IP address, never this browser key.
5. Billing > **Budgets & alerts**: make a budget (for example ₹2,000 a month) with alerts at 50%, 90% and 100%.
   APIs & Services > Maps JavaScript API > Quotas: lower the daily "Map loads" quota so a bug or abuse cannot run up a bill.

## Where the values go

| Where | Name | Value |
| :-- | :-- | :-- |
| Server `deploy/.env` (or Coolify's variables) | `GOOGLE_MAPS_API_KEY` | the API key |
| Same | `GOOGLE_MAP_ID` | the map ID |
| Parent app `educentrex_parent_app/.env` | `GOOGLE_MAPS_KEY`, `GOOGLE_MAP_ID` | the same two values |
| Staff app `school_mob_app/.env` | `GOOGLE_MAPS_KEY`, `GOOGLE_MAP_ID` | the same two values (My bus, for a teacher or staff member who was given a bus) |
| Website dev (`FrontEnd-React/.env.local`) | `VITE_GOOGLE_MAPS_API_KEY`, `VITE_GOOGLE_MAP_ID` | only to try it on localhost (add `http://localhost:5173/*` to the key's referrers) |

The website reads them at **build** time (`deploy/Dockerfile.web`): rebuild the `web` service after a change. The parent app reads them at build
time too: make a new app build.

The key is public by nature (every visitor's browser gets it): its restriction in step 4 is what protects it. Do not leave it unrestricted.

## What costs money

Google charges per **map load** (a person opening a map), not per bus movement. Dynamic Maps has a free monthly allowance, then a price per
1,000 loads (check the current figures at https://developers.google.com/maps/billing-and-pricing/pricing). The school's staff open the map a
few times a day; parents open it when they check the bus. The budget alert and the daily quota in step 5 are the safety net.

If the bill ever matters, the parent app's map can move to the native Android Maps SDK (no per-load charge for mobile maps); only
`features/bus/BusMap.tsx` changes.

## Checking it works

- Website: open Live tracking. Right-click the map: it is Google's map (Google logo bottom left). In the browser console there must be no
  `RefererNotAllowedMapError` or `ApiNotActivatedMapError`; if there is, the map area shows "Google Maps could not load".
- Parent app: a child with a running trip > School bus > the map shows the bus; it glides to each new position.
- Staff app: a teacher or staff member with a bus and a running trip > More > My bus > Live bus location: the same map, moved on each reading (every 10 seconds); below it "Open in Google Maps" still opens the Maps app.

## Files

- Website: `FrontEnd-React/src/components/transport/` `LiveMap.tsx` (the notice when there is no key or Google refuses it), `GoogleLiveMap.tsx`,
  `mapConfig.ts`.
- Parent app: `src/features/bus/BusMap.tsx` and `busMapPage.ts` (the page inside the web view), `src/core/config/env.ts` (`mapsKey`, `mapsId`).
- Staff app: `src/features/personbus/ui/BusMap.tsx` and `personbus/busMapPage.ts` (the same two files), `src/core/config/env.ts`; `react-native-webview` is a native module, so the app needs a new build.
