/**
 * Where the bus is, on the phone's own Google map (Maps SDK for Android): Google charges nothing for its use, however often parents open it.
 * Android only; the iPhone keeps the web view in `BusMap.tsx` (Metro takes this file on Android, that one elsewhere).
 * It needs GOOGLE_MAPS_ANDROID_KEY in `.env` (a key restricted to this app, not the browser key); with none the card says the map is unavailable.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, {
  Marker,
  PROVIDER_GOOGLE,
  type MapMarker,
} from 'react-native-maps';
import Svg, { Path } from 'react-native-svg';
import { mapsAndroidKey } from '@/core/config/env';
import { colors } from '@/core/theme/theme';

/** A bus moves to each new position over this long (it glides instead of jumping). */
const GLIDE_MS = 1000;
const ZOOM = 15;

/** Only real positions go to the map: a bad number would crash the native view. */
const point = (lat: number, lng: number) => ({
  latitude: Number.isFinite(lat) ? lat : 0,
  longitude: Number.isFinite(lng) ? lng : 0,
});

export function BusMap({ lat, lng }: { lat: number; lng: number }) {
  const map = useRef<MapView>(null);
  const marker = useRef<MapMarker>(null);
  // The marker's picture is drawn once, then left alone: a marker that keeps redrawing its view drains the battery.
  const [drawing, setDrawing] = useState(true);
  const first = useRef(point(Number(lat), Number(lng)));
  const at = useRef(first.current);

  useEffect(() => {
    const next = point(Number(lat), Number(lng));
    if (next.latitude === at.current.latitude && next.longitude === at.current.longitude) {
      return;
    }
    at.current = next;
    marker.current?.animateMarkerToCoordinate(next, GLIDE_MS);
    // The map follows the bus only when it has left the screen, so a parent looking around is not pulled back each time.
    void map.current
      ?.getMapBoundaries()
      .then(({ northEast, southWest }) => {
        const inside =
          next.latitude <= northEast.latitude &&
          next.latitude >= southWest.latitude &&
          next.longitude <= northEast.longitude &&
          next.longitude >= southWest.longitude;
        if (!inside) {
          map.current?.animateCamera({ center: next }, { duration: GLIDE_MS });
        }
      })
      .catch(() => undefined);
  }, [lat, lng]);

  if (mapsAndroidKey === '') {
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
      <MapView
        ref={map}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        initialCamera={{ center: first.current, zoom: ZOOM, heading: 0, pitch: 0 }}
        toolbarEnabled={false}
        showsPointsOfInterests={false}
        pitchEnabled={false}
        rotateEnabled={false}
      >
        <Marker
          ref={marker}
          coordinate={first.current}
          tracksViewChanges={drawing}
          anchor={{ x: 0.5, y: 0.5 }}
          accessibilityLabel="Bus"
        >
          <View style={styles.bus} onLayout={() => setTimeout(() => setDrawing(false), 300)}>
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M6 4h12a2 2 0 0 1 2 2v10H4V6a2 2 0 0 1 2-2zM4 11h16M7 16v3M17 16v3" />
            </Svg>
          </View>
        </Marker>
      </MapView>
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
  map: { flex: 1 },
  bus: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#047857',
    borderWidth: 3,
    borderColor: '#fff',
  },
  unavailable: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  unavailableText: { color: colors.muted, textAlign: 'center' },
});
