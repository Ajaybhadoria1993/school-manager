/** The two page shapes: a home with who is signed in, and an inner page with a title. */
import React, { useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  RefreshControl,
  StatusBar,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, layout } from '@/core/theme/theme';
import { initialsOf } from '@/core/utils/dates';
import { AppText } from './AppText';
import { Backdrop, Gradient } from './Gradient';
import { Icon, type IconName } from './Icon';

/** Room the floating bottom bar takes at the foot of a tab page. */
export const BAR_SPACE = layout.barHeight + layout.barMargin * 2;

export function GlassButton({
  icon,
  label,
  onPress,
  count,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** Unread, shown as an orange dot with the number. */
  count?: number;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={count ? `${label}, ${count} new` : label}
      style={({ pressed }) => [styles.glassButton, pressed && styles.pressed]}
    >
      <Icon name={icon} size={20} color={colors.white} />
      {count ? (
        <View style={styles.count}>
          <AppText size={10} weight={800}>
            {count > 9 ? '9+' : count}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

interface BodyProps {
  children: React.ReactNode;
  /** Leave room for the floating bar. */
  tab?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** The foot of the page is near: time to read the next part of a long list. */
  onEndReached?: () => void;
  /** A bar fixed under the page (the box a message is written in). */
  footer?: React.ReactNode;
  /** The page starts at its foot, and goes there again whenever this changes (a conversation). */
  endKey?: string;
}

/** How close to the foot counts as near. */
const NEAR_END = 400;

interface FrameProps extends BodyProps {
  headerHeight: number;
  radius: number;
  head: React.ReactNode;
}

function Frame({
  headerHeight,
  radius,
  head,
  children,
  tab,
  refreshing,
  onRefresh,
  onEndReached,
  footer,
  endKey,
}: FrameProps) {
  const list = useRef<React.ComponentRef<typeof Animated.ScrollView>>(null);
  const atEnd = useRef<string | undefined>(undefined);
  const insets = useSafeAreaInsets();
  // The header slides up as the page scrolls, so content never ends in the middle of it.
  const [scrollY] = useState(() => new Animated.Value(0));
  const clip = layout.contentTop - 8;
  const travel = headerHeight - clip;
  const lift = scrollY.interpolate({
    inputRange: [0, travel],
    outputRange: [0, -travel],
    extrapolate: 'clamp',
  });
  return (
    <View style={styles.page}>
      <StatusBar barStyle="light-content" />
      <Backdrop />
      <Animated.View
        style={[
          styles.header,
          {
            height: insets.top + headerHeight,
            borderBottomLeftRadius: radius,
            borderBottomRightRadius: radius,
            transform: [{ translateY: lift }],
          },
        ]}
      >
        <Gradient kind="header" />
      </Animated.View>
      <View style={[styles.headRow, { top: insets.top + 14 }]}>{head}</View>
      <Animated.ScrollView
        ref={list}
        onContentSizeChange={() => {
          if (endKey && atEnd.current !== endKey) {
            atEnd.current = endKey;
            list.current?.scrollToEnd({ animated: false });
          }
        }}
        style={{ marginTop: insets.top + clip }}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          {
            useNativeDriver: true,
            listener: ({
              nativeEvent: e,
            }: NativeSyntheticEvent<NativeScrollEvent>) => {
              const left =
                e.contentSize.height -
                e.layoutMeasurement.height -
                e.contentOffset.y;
              if (left < NEAR_END) {
                onEndReached?.();
              }
            },
          },
        )}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.body,
          {
            paddingBottom: footer
              ? 12
              : insets.bottom + (tab ? BAR_SPACE + 8 : 24),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={!!refreshing}
              onRefresh={onRefresh}
              colors={[colors.navy]}
            />
          ) : undefined
        }
      >
        {children}
      </Animated.ScrollView>
      {footer ? (
        <View style={{ paddingBottom: insets.bottom }}>{footer}</View>
      ) : null}
    </View>
  );
}

export function HomeScreen({
  name,
  sub,
  unread,
  onProfile,
  onNotifications,
  ...body
}: BodyProps & {
  name: string;
  sub: string;
  unread: number;
  onProfile: () => void;
  onNotifications: () => void;
}) {
  return (
    <Frame
      {...body}
      tab
      headerHeight={layout.homeHeader}
      radius={38}
      head={
        <>
          <Pressable
            onPress={onProfile}
            accessibilityRole="button"
            accessibilityLabel="My profile"
            style={styles.me}
          >
            <AppText size={15} weight={800} color={colors.navy}>
              {initialsOf(name)}
            </AppText>
          </Pressable>
          <View style={styles.headText}>
            <AppText
              size={19}
              weight={700}
              color={colors.white}
              numberOfLines={1}
            >
              {name}
            </AppText>
            <AppText size={12} color={colors.onHeader} numberOfLines={1}>
              {sub}
            </AppText>
          </View>
          <GlassButton
            icon="bell"
            label="Notifications"
            count={unread}
            onPress={onNotifications}
          />
        </>
      }
    />
  );
}

export function PageScreen({
  title,
  sub,
  onBack,
  action,
  ...body
}: BodyProps & {
  title: string;
  sub?: string;
  onBack?: () => void;
  action?: React.ReactNode;
}) {
  return (
    <Frame
      {...body}
      headerHeight={layout.pageHeader}
      radius={34}
      head={
        <>
          {onBack && <GlassButton icon="back" label="Back" onPress={onBack} />}
          <View style={styles.headText}>
            <AppText
              size={19}
              weight={700}
              color={colors.white}
              numberOfLines={1}
              accessibilityRole="header"
            >
              {title}
            </AppText>
            {sub ? (
              <AppText size={12} color={colors.onHeader} numberOfLines={1}>
                {sub}
              </AppText>
            ) : null}
          </View>
          {action}
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.page },
  header: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    overflow: 'hidden',
  },
  headRow: {
    position: 'absolute',
    left: layout.side,
    right: layout.side,
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    zIndex: 1,
  },
  headText: { flex: 1 },
  body: {
    paddingHorizontal: layout.side,
    paddingTop: 8,
    gap: layout.gap,
  },
  glassButton: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.30)',
  },
  count: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.orange,
  },
  me: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: 2.5,
    borderColor: colors.orange,
  },
  pressed: { opacity: 0.7 },
});
