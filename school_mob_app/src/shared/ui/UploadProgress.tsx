/** The loader of every upload of a photo or document: a ring that fills from 1 to 100 per cent, above any window. */
import React, { useEffect, useState } from 'react';
import { Animated, Easing, Modal, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { hideUpload, useUpload } from '@/core/network/uploadProgress';
import { colors, tones } from '@/core/theme/theme';
import { AppText } from './AppText';
import { KeyboardRoom } from './KeyboardRoom';

const SIZE = 96;
const RADIUS = 38;
const AROUND = 2 * Math.PI * RADIUS;
const WORDS = {
  sending: 'Uploading...',
  saving: 'Saving, please wait...',
  done: 'Uploaded',
};

export function UploadProgress() {
  const upload = useUpload(s => s.upload);
  return upload ? <Loader {...upload} /> : null;
}

function Loader({
  percent,
  stage,
}: {
  percent: number;
  stage: keyof typeof WORDS;
}) {
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const spin = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: 1100,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    spin.start();
    return () => spin.stop();
  }, [turn]);
  const rotate = turn.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const done = stage === 'done';
  const colour = done ? tones.green[0] : colors.link;

  return (
    // The back button takes the loader away; the upload itself goes on.
    <Modal transparent animationType="fade" onRequestClose={hideUpload}>
      <KeyboardRoom>
        <View style={styles.scrim}>
          <View
            style={styles.card}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={WORDS[stage]}
            accessibilityValue={{ min: 0, max: 100, now: percent }}
          >
            <View style={styles.ring}>
              <Svg width={SIZE} height={SIZE} style={styles.filled}>
                <Circle
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  r={RADIUS}
                  stroke={colors.border}
                  strokeWidth={8}
                  fill="none"
                />
                <Circle
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  r={RADIUS}
                  stroke={colour}
                  strokeWidth={8}
                  strokeLinecap="round"
                  strokeDasharray={AROUND}
                  strokeDashoffset={AROUND * (1 - percent / 100)}
                  fill="none"
                />
              </Svg>
              {!done && (
                <Animated.View
                  style={[styles.spinner, { transform: [{ rotate }] }]}
                >
                  <View style={styles.dot} />
                </Animated.View>
              )}
              <AppText size={20} weight={700}>
                {`${percent}%`}
              </AppText>
            </View>
            <AppText weight={600}>{WORDS[stage]}</AppText>
          </View>
        </View>
      </KeyboardRoom>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15,23,42,0.45)',
  },
  card: {
    minWidth: 220,
    alignItems: 'center',
    gap: 14,
    padding: 24,
    borderRadius: 24,
    backgroundColor: colors.white,
  },
  ring: {
    width: SIZE,
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The ring starts filling from the top.
  filled: { position: 'absolute', transform: [{ rotate: '-90deg' }] },
  spinner: { position: 'absolute', width: SIZE, height: SIZE },
  dot: {
    alignSelf: 'center',
    marginTop: SIZE / 2 - RADIUS - 5,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.orange,
  },
});
