/**
 * Where the bus is, on Google Maps (GOOGLE_MAPS_KEY in `.env`), the only map. It is a page in a web view; the page is loaded once and
 * each new position only moves the marker. With no key, or if Google refuses it, the card says the map is unavailable.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WebView as RNWebView, type WebViewProps } from 'react-native-webview';
import { env, mapsId, mapsKey } from '@/core/config/env';
import { colors } from '@/core/theme/theme';
import { busMapPage, MAPS_FAILED } from '../busMapPage';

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
  // The first position draws the page; later ones move the marker.
  const first = useRef({ lat: Number(lat), lng: Number(lng) });
  const html = useMemo(
    () => busMapPage(first.current.lat, first.current.lng, mapsKey, mapsId),
    [],
  );
  const move = () =>
    web.current?.injectJavaScript(
      `window.move && move(${Number(lat)}, ${Number(lng)}); true;`,
    );
  useEffect(move);

  if (mapsKey === '' || googleFailed) {
    return (
      <View style={[styles.frame, styles.unavailable]} accessibilityLabel="Map unavailable">
        <Text style={styles.unavailableText}>
          The map is not available right now. Please try again later.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.frame} accessibilityLabel="Bus on the map">
      <WebView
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
  unavailable: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  unavailableText: { color: colors.muted, textAlign: 'center' },
});
