/**
 * The blue bar at the foot (2026-12-10, owner's reference): the open tab's icon stands in a white circle above the bar, with an orange dot under
 * its name; the circle slides to the tab that is tapped. It stands above Android's own buttons, whose strip the page draws (Screen.tsx).
 */
import React, { useEffect, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, layout, shadows } from '@/core/theme/theme';
import { AppText } from './AppText';
import { Gradient } from './Gradient';
import { Icon, type IconName } from './Icon';

export interface BarItem<K extends string = string> {
  key: K;
  label: string;
  icon: IconName;
  /** How many wait there (unread messages): a small number on the icon. */
  count?: number;
  /** Switched off for the school: greyed and cannot be pressed. */
  off?: boolean;
}

const CIRCLE = 54;
const SIDE = 6;

export function BottomBar<K extends string>({
  items,
  active,
  onSelect,
}: {
  items: readonly BarItem<K>[];
  active: K;
  onSelect: (key: K) => void;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const index = Math.max(
    0,
    items.findIndex(item => item.key === active),
  );
  const [place] = useState(() => new Animated.Value(index));
  useEffect(() => {
    Animated.spring(place, {
      toValue: index,
      speed: 14,
      bounciness: 7,
      useNativeDriver: true,
    }).start();
  }, [index, place]);
  const each = (width - SIDE * 2) / items.length;

  return (
    <View
      testID="bottom-bar"
      style={[styles.bar, { bottom: insets.bottom }]}
      accessibilityRole="tablist"
    >
      <View style={styles.fill}>
        <Gradient kind="button" />
      </View>
      <Animated.View
        testID="bar-circle"
        pointerEvents="none"
        style={[
          styles.circle,
          {
            left: SIDE + (each - CIRCLE) / 2,
            transform: [{ translateX: Animated.multiply(place, each) }],
          },
        ]}
      >
        <Icon name={items[index].icon} size={24} color={colors.navy} />
      </Animated.View>
      {items.map(item => {
        const on = item.key === active;
        const ink = on ? colors.white : colors.onHeader;
        return (
          <Pressable
            key={item.key}
            onPress={() => onSelect(item.key)}
            disabled={item.off}
            accessibilityRole="tab"
            accessibilityLabel={
              item.count ? `${item.label}, ${item.count} unread` : item.label
            }
            accessibilityState={{ selected: on, ...(item.off && { disabled: true }) }}
            style={[styles.item, item.off && styles.off]}
          >
            {/* The open tab's icon is up in the circle. */}
            <View style={styles.icon}>
              {!on && <Icon name={item.icon} size={22} color={ink} />}
              {!on && !!item.count && (
                <View style={styles.count}>
                  <AppText
                    size={10}
                    weight={800}
                    color={colors.white}
                    maxFontSizeMultiplier={1}
                  >
                    {item.count > 99 ? '99+' : item.count}
                  </AppText>
                </View>
              )}
            </View>
            <AppText
              size={11}
              weight={on ? 800 : 600}
              color={ink}
              numberOfLines={1}
              maxFontSizeMultiplier={1}
            >
              {item.label}
            </AppText>
            {/* Made anew when it shows: a colour put on later left Android drawing a square. */}
            <View key={on ? 'on' : 'off'} style={on ? styles.dot : styles.noDot} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: layout.barHeight,
    flexDirection: 'row',
    paddingHorizontal: SIDE,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    ...shadows.bar,
  },
  // The colour is clipped to the round corners; the circle above stands outside it.
  fill: {
    ...StyleSheet.absoluteFill,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    overflow: 'hidden',
  },
  circle: {
    position: 'absolute',
    top: -layout.barLift,
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: CIRCLE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: 4,
    borderColor: '#cfdcff',
    ...shadows.barItem,
  },
  off: { opacity: 0.35 },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  icon: { height: 24, alignItems: 'center', justifyContent: 'center' },
  count: {
    position: 'absolute',
    top: -5,
    left: 11,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.danger,
  },
  // Always painted (clear), so Android keeps it round when it turns orange.
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.orange },
  noDot: { width: 6, height: 6 },
});
