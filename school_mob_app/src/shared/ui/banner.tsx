/**
 * A card at the top of the screen for something that came while the app is open (a chat message): the phone rings by itself only while the app
 * is closed or behind another. A press opens what it is about; otherwise it goes by itself.
 */
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { colors } from '@/core/theme/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

interface Banner {
  icon: IconName;
  title: string;
  text: string;
  onPress: () => void;
}

const useBanner = create<{ banner: Banner | null }>(() => ({ banner: null }));

const SHOWN_MS = 6000;

export const showBanner = (banner: Banner) => useBanner.setState({ banner });
export const hideBanner = () => useBanner.setState({ banner: null });

export function BannerHost() {
  const banner = useBanner(s => s.banner);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!banner) {
      return;
    }
    const timer = setTimeout(hideBanner, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [banner]);
  if (!banner) {
    return null;
  }
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.card, { top: insets.top + 8 }]}
    >
      <Pressable
        onPress={() => {
          hideBanner();
          banner.onPress();
        }}
        accessibilityRole="button"
        accessibilityLabel={`${banner.title}: ${banner.text}`}
        style={({ pressed }) => [styles.open, pressed && styles.pressed]}
      >
        <View style={styles.icon}>
          <Icon name={banner.icon} size={18} color={colors.white} />
        </View>
        <View style={styles.words}>
          <AppText size={14} weight={700} numberOfLines={1}>
            {banner.title}
          </AppText>
          <AppText size={13} color={colors.muted} numberOfLines={2}>
            {banner.text}
          </AppText>
        </View>
      </Pressable>
      <Pressable
        onPress={hideBanner}
        accessibilityRole="button"
        accessibilityLabel="Close"
        hitSlop={8}
        style={styles.close}
      >
        <Icon name="close" size={14} color={colors.muted} stroke={2.2} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    boxShadow: '0px 10px 28px rgba(15,23,42,0.28)',
  },
  open: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.link,
  },
  words: { flex: 1, gap: 1 },
  close: { padding: 14 },
  pressed: { opacity: 0.7 },
});
