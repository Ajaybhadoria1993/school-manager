/**
 * Where the bus is, on the same OpenStreetMap tiles as the website (Leaflet in a web view, so no map key is needed). The page is loaded
 * once; each new position only moves the marker.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView as RNWebView, type WebViewProps } from 'react-native-webview';
import { env } from '@/core/config/env';
import { colors } from '@/core/theme/theme';

interface WebHandle {
  injectJavaScript(script: string): void;
}
// react-native-webview's class typings resolve to `never` props under React 19 types.
const WebView = RNWebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<WebHandle> }
>;

const LEAFLET = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet';

const page = (lat: number, lng: number) => `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<link rel="stylesheet" href="${LEAFLET}.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">
<script src="${LEAFLET}.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
<style>html,body,#map{margin:0;height:100%}.bus{box-sizing:border-box;width:38px;height:38px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#047857;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.45)}</style>
</head><body><div id="map"></div><script>
var map = L.map('map').setView([${lat}, ${lng}], 15);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 19, attribution: '&copy; OpenStreetMap contributors'}).addTo(map);
var bus = L.marker([${lat}, ${lng}], {icon: L.divIcon({className: '', html: '<div class="bus"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h12a2 2 0 0 1 2 2v10H4V6a2 2 0 0 1 2-2zM4 11h16M7 16v3M17 16v3"/></svg></div>', iconSize: [38, 38], iconAnchor: [19, 19]})}).addTo(map);
function move(lat, lng) { bus.setLatLng([lat, lng]); if (!map.getBounds().contains([lat, lng])) { map.panTo([lat, lng]); } }
</script></body></html>`;

export function BusMap({ lat, lng }: { lat: number; lng: number }) {
  const web = useRef<WebHandle>(null);
  // The first position draws the page; later ones move the marker.
  const [html] = useState(() => page(Number(lat), Number(lng)));
  const move = () =>
    web.current?.injectJavaScript(
      `window.move && move(${Number(lat)}, ${Number(lng)}); true;`,
    );
  useEffect(move);

  return (
    <View style={styles.frame} accessibilityLabel="Bus on the map">
      <WebView
        ref={web}
        originWhitelist={['*']}
        // The tile server asks who is calling: the school's own server.
        source={{ html, baseUrl: env.origin }}
        onLoadEnd={move}
        // Only this map: a tapped link goes nowhere.
        onShouldStartLoadWithRequest={request =>
          request.url === 'about:blank' ||
          request.url.replace(/\/$/, '') === env.origin
        }
        style={styles.web}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    height: 300,
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  web: { flex: 1 },
});
