/**
 * The page the bus map shows inside a web view: Google Maps when there is a key, otherwise (or when Google refuses the key) the same
 * OpenStreetMap + Leaflet map as before. Both define `move(lat, lng)`, which the app calls for each new position.
 */

export type MapProvider = 'google' | 'osm';

/** What the page tells the app when Google cannot be used. */
export const MAPS_FAILED = 'maps-failed';

/** Google when there is a key and Google has not refused it; otherwise OpenStreetMap. */
export const providerOf = (key: string, googleFailed: boolean): MapProvider =>
  key.trim() !== '' && !googleFailed ? 'google' : 'osm';

const LEAFLET = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet';

const BUS_ICON =
  '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h12a2 2 0 0 1 2 2v10H4V6a2 2 0 0 1 2-2zM4 11h16M7 16v3M17 16v3"/></svg>';

const BUS_STYLE =
  'html,body,#map{margin:0;height:100%}.bus{box-sizing:border-box;width:38px;height:38px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#047857;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.45)}';

/** A number that is safe to write into the page (a bad value becomes 0, never script). */
const num = (n: number) => (Number.isFinite(n) ? n : 0);

function osmPage(lat: number, lng: number): string {
  return `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<link rel="stylesheet" href="${LEAFLET}.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">
<script src="${LEAFLET}.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
<style>${BUS_STYLE}</style>
</head><body><div id="map"></div><script>
var map = L.map('map').setView([${lat}, ${lng}], 15);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 19, attribution: '&copy; OpenStreetMap contributors'}).addTo(map);
var bus = L.marker([${lat}, ${lng}], {icon: L.divIcon({className: '', html: '<div class="bus">${BUS_ICON}</div>', iconSize: [38, 38], iconAnchor: [19, 19]})}).addTo(map);
function move(lat, lng) { bus.setLatLng([lat, lng]); if (!map.getBounds().contains([lat, lng])) { map.panTo([lat, lng]); } }
</script></body></html>`;
}

function googlePage(lat: number, lng: number, key: string, mapId: string): string {
  return `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>${BUS_STYLE}</style>
</head><body><div id="map"></div><script>
var map, bus, at = {lat: ${lat}, lng: ${lng}}, frame = 0;
function tell(text) { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text); }
// Google calls this when the key is wrong, not allowed for this address, or billing is off.
window.gm_authFailure = function () { tell('${MAPS_FAILED}'); };
function initMap() {
  map = new google.maps.Map(document.getElementById('map'), {
    center: at, zoom: 15, mapId: ${JSON.stringify(mapId).replace(/</g, '\\u003c')}, disableDefaultUI: true, zoomControl: true,
    gestureHandling: 'greedy', clickableIcons: false
  });
  var el = document.createElement('div');
  el.className = 'bus';
  el.innerHTML = '${BUS_ICON}';
  bus = new google.maps.marker.AdvancedMarkerElement({ map: map, position: at, content: el });
}
// The bus glides to each new position (a second) instead of jumping.
function move(lat, lng) {
  if (!map) { at = {lat: lat, lng: lng}; return; }
  var from = at, to = {lat: lat, lng: lng}, start = performance.now();
  cancelAnimationFrame(frame);
  (function step(now) {
    var t = Math.min(1, (now - start) / 1000);
    at = {lat: from.lat + (to.lat - from.lat) * t, lng: from.lng + (to.lng - from.lng) * t};
    bus.position = at;
    if (t < 1) frame = requestAnimationFrame(step);
  })(start);
  if (!map.getBounds() || !map.getBounds().contains(to)) map.panTo(to);
}
</script>
<script async src="https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=marker&v=weekly&region=IN&callback=initMap" onerror="tell('${MAPS_FAILED}')"></script>
</body></html>`;
}

export function busMapPage(
  provider: MapProvider,
  lat: number,
  lng: number,
  key = '',
  mapId = 'DEMO_MAP_ID',
): string {
  const la = num(lat);
  const ln = num(lng);
  return provider === 'google'
    ? googlePage(la, ln, key.trim(), mapId)
    : osmPage(la, ln);
}
