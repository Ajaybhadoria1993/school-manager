/** The two page shapes: a home with who is signed in, and an inner page with a title. */
import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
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
import { FocusChain } from './focusChain';
import { GlassButton } from './GlassButton';
import { NavArea } from './NavArea';

/** Room the bottom bar and its raised circle take at the foot of a tab page. */
export const BAR_SPACE = layout.barHeight + layout.barLift;

export { GlassButton };

/** A button with its words at the right of a page's title (Add student, Add inquiry). */
export function HeaderButton({
  icon = 'plus',
  label,
  onPress,
  loading,
}: {
  icon?: IconName;
  label: string;
  onPress: () => void;
  loading?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={colors.navy} />
      ) : (
        <Icon name={icon} size={16} color={colors.navy} />
      )}
      <AppText size={13} weight={700} color={colors.navy} numberOfLines={1}>
        {label}
      </AppText>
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
      {/* The keyboard pushes the page up, so the box being written in and the ones under it stay in sight. */}
      <KeyboardAvoidingView
        behavior="padding"
        keyboardVerticalOffset={14}
        style={styles.flex}
      >
        <FocusChain>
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
        </FocusChain>
        {footer ? (
          <View style={{ paddingBottom: insets.bottom }}>{footer}</View>
        ) : null}
      </KeyboardAvoidingView>
      {/* The page never runs under Android's buttons. */}
      <NavArea />
    </View>
  );
}

export function HomeScreen({
  name,
  sub,
  post,
  unread,
  chat,
  onProfile,
  onNotifications,
  onSchool,
  ...body
}: BodyProps & {
  name: string;
  sub: string;
  /** "Class Teacher · 5A", shown as a badge before the school. */
  post?: string;
  unread: number;
  /** Chat beside the bell, with how many messages wait; left out when the school has no chat. */
  chat?: { unread: number; onPress: () => void };
  onProfile: () => void;
  onNotifications: () => void;
  /** Given when there is another school to move to: the school's name is then tapped to switch. */
  onSchool?: () => void;
}) {
  const schoolName = (
    <AppText
      size={12}
      color={colors.onHeader}
      numberOfLines={1}
      style={styles.subText}
    >
      {sub}
    </AppText>
  );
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
            <View style={styles.subRow}>
              {!!post && (
                <View style={styles.post}>
                  <Icon name="school" size={12} color={colors.navy} />
                  <AppText
                    size={11}
                    weight={700}
                    color={colors.navy}
                    numberOfLines={1}
                    style={styles.postText}
                  >
                    {post}
                  </AppText>
                </View>
              )}
              {onSchool ? (
                <Pressable
                  onPress={onSchool}
                  accessibilityRole="button"
                  accessibilityLabel="Switch school"
                  hitSlop={12}
                  style={styles.school}
                >
                  {schoolName}
                  <Icon name="swap" size={14} color={colors.onHeader} />
                </Pressable>
              ) : (
                schoolName
              )}
            </View>
          </View>
          {chat ? (
            <GlassButton
              icon="chat"
              label="Chat"
              count={chat.unread}
              onPress={chat.onPress}
            />
          ) : null}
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
  flex: { flex: 1 },
  headerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: colors.white,
  },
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
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  post: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '78%',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.orange,
  },
  postText: { flexShrink: 1 },
  subText: { flexShrink: 1 },
  school: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  body: {
    paddingHorizontal: layout.side,
    paddingTop: 8,
    gap: layout.gap,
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
