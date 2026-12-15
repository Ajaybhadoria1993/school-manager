/**
 * Where the bus is. Google Maps when the build has a key (GOOGLE_MAPS_KEY in `.env`), otherwise, or if Google refuses the key, the
 * OpenStreetMap map the app always had. Both are a page in a web view; the page is loaded once and each new position only moves the
 * marker.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView as RNWebView, type WebViewProps } from 'react-native-webview';
import { env, mapsId, mapsKey } from '@/core/config/env';
import { colors } from '@/core/theme/theme';
import { busMapPage, MAPS_FAILED, providerOf } from './busMapPage';

interface WebHandle {
  injectJavaScript(script: string): void;
}
// react-native-webview's class typings resolve to `never` props under React 19 types.
const WebView = RNWebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<WebHandle> }
>;

export function BusMap({ lat, lng }: { lat: number; lng: number }) {
  const web = useRef<WebHandle>(null);
  const [googleFailed, setGoogleFailed] = useState(false);
  const provider = providerOf(mapsKey, googleFailed);
  // The first position draws the page; later ones move the marker. A change of map (Google refused) draws it again.
  const first = useRef({ lat: Number(lat), lng: Number(lng) });
  const html = useMemo(
    () => busMapPage(provider, first.current.lat, first.current.lng, mapsKey, mapsId),
    [provider],
  );
  const move = () =>
    web.current?.injectJavaScript(
      `window.move && move(${Number(lat)}, ${Number(lng)}); true;`,
    );
  useEffect(move);

  return (
    <View style={styles.frame} accessibilityLabel="Bus on the map">
      <WebView
        key={provider}
        ref={web}
        originWhitelist={['*']}
        // The map servers ask who is calling: the school's own server (this is also what the Google key is restricted to).
        source={{ html, baseUrl: env.origin }}
        onLoadEnd={move}
        onMessage={event => {
          if (event.nativeEvent.data === MAPS_FAILED) {
            setGoogleFailed(true);
          }
        }}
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
