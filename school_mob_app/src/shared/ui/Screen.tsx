/** The two page shapes: a home with who is signed in, and an inner page with a title. */
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Animated,
  Keyboard,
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
import { colors, gradients, layout } from '@/core/theme/theme';
import { initialsOf } from '@/core/utils/dates';
import { AppText } from './AppText';
import { Backdrop, Gradient } from './Gradient';
import { Icon, type IconName } from './Icon';
import { FocusChain } from './focusChain';
import { GlassButton } from './GlassButton';
import { NavArea } from './NavArea';
import {
  PageScrollProvider,
  VisitContext,
  firstBelow,
  useOnChange,
  type Spot,
} from './scrollTop';
import { HistoryButton } from '@/features/history/ui/HistoryButton';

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
/** A box in red this near the top is in sight from there, with what the form says above it. */
const NEAR_TOP = 160;
/** The header's one line: what the heights in the theme are drawn for. */
const HEAD_ROW = 50;
/** Room left above the box in red the page goes to. */
const WRONG_ROOM = 24;

interface FrameProps extends BodyProps {
  headerHeight: number;
  radius: number;
  head: React.ReactNode;
  /** A second line of the header, under the first. */
  below?: React.ReactNode;
}

function Frame({
  headerHeight,
  radius,
  head,
  below,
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
  const toTop = useCallback(() => {
    // The keyboard first: a box still being written in would pull the page back down to itself.
    Keyboard.dismiss();
    list.current?.scrollTo({ y: 0, animated: false });
  }, []);
  // The boxes in red, and the refusals of the form: at each one the page goes to the first of them.
  const start = useRef<Spot>(null);
  const [spots] = useState(() => new Set<Spot>());
  const [refusal, setRefusal] = useState({ count: 0, orTop: false });
  const pageScroll = useMemo(
    () => ({
      toTop,
      toWrong: (orTop = false) =>
        setRefusal(r => ({ count: r.count + 1, orTop })),
      join: (spot: Spot) => {
        spots.add(spot);
        return () => {
          spots.delete(spot);
        };
      },
    }),
    [toTop, spots],
  );
  // After the drawing that turned the boxes red, so they are there to be found.
  useEffect(() => {
    if (refusal.count === 0 || !start.current) {
      return undefined;
    }
    let live = true;
    void firstBelow(start.current, [...spots]).then(y => {
      if (!live) {
        return;
      }
      if (y !== null) {
        Keyboard.dismiss();
        list.current?.scrollTo({
          y: y < NEAR_TOP ? 0 : y - WRONG_ROOM,
          animated: false,
        });
      } else if (refusal.orTop) {
        toTop();
      }
    });
    return () => {
      live = false;
    };
  }, [refusal, spots, toTop]);
  // A tab of the bottom bar opened again. A conversation keeps to its foot.
  useOnChange(useContext(VisitContext), () => {
    if (!endKey) {
      toTop();
    }
  });
  const insets = useSafeAreaInsets();
  // The header slides up as the page scrolls, so content never ends in the middle of it.
  const [scrollY] = useState(() => new Animated.Value(0));
  // A long school name or a second line makes the header taller, and the page starts that much lower.
  const [extra, setExtra] = useState(0);
  const clip = layout.contentTop - 8 + extra;
  const travel = headerHeight + extra - clip;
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
            height: insets.top + headerHeight + extra,
            borderBottomLeftRadius: radius,
            borderBottomRightRadius: radius,
            transform: [{ translateY: lift }],
          },
        ]}
      >
        {/* Android keeps the first size of a drawing, so a taller header is drawn anew. */}
        <Gradient key={extra} kind="header" />
      </Animated.View>
      <View
        testID="page-head"
        onLayout={e =>
          setExtra(
            Math.max(0, Math.ceil(e.nativeEvent.layout.height) - HEAD_ROW),
          )
        }
        style={[styles.head, { top: insets.top + 14 }]}
      >
        <View style={styles.headRow}>{head}</View>
        {below}
      </View>
      {/* The keyboard pushes the page up, so the box being written in and the ones under it stay in sight. */}
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={14} style={styles.flex}>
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
        <View
          ref={start}
          collapsable={false}
          pointerEvents="none"
          style={styles.start}
        />
        <PageScrollProvider value={pageScroll}>{children}</PageScrollProvider>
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
  role,
  school,
  post,
  below,
  unread,
  onProfile,
  onNotifications,
  ...body
}: BodyProps & {
  name: string;
  /** "Admin", "Teacher": a badge beside the name. */
  role: string;
  /** Under the name, on as many lines as it takes. */
  school: string;
  /** "Class Teacher · 5A", in place of the role. */
  post?: string;
  /** The switch between boards and branches. */
  below?: React.ReactNode;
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
      below={below}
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
            <View style={styles.nameRow}>
              <AppText
                size={19}
                weight={700}
                color={colors.white}
                style={styles.name}
              >
                {name}
              </AppText>
              <View style={styles.post}>
                {post ? (
                  <Icon name="school" size={12} color={colors.navy} />
                ) : null}
                <AppText
                  size={11}
                  weight={700}
                  color={colors.navy}
                  style={styles.postText}
                >
                  {post || role}
                </AppText>
              </View>
            </View>
            {school ? (
              <AppText
                size={13}
                weight={600}
                color={colors.onHeader}
                style={styles.school}
              >
                {school}
              </AppText>
            ) : null}
          </View>
          {/* Who changed what in the school (docs/history.md): for whom the school lets see it. */}
          <HistoryButton />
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
          {/* Every inner page: this page's history (features/history/scope.ts says which), for whom the school lets see it. */}
          <HistoryButton />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.page },
  flex: { flex: 1 },
  start: { position: 'absolute', top: 0, left: 0, width: 1, height: 1 },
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
    backgroundColor: gradients.header[1].color,
  },
  head: {
    position: 'absolute',
    left: layout.side,
    right: layout.side,
    gap: 10,
    zIndex: 1,
  },
  headRow: {
    minHeight: HEAD_ROW,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headText: { flex: 1 },
  nameRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 3,
  },
  name: { maxWidth: '100%' },
  post: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.orange,
  },
  postText: { flexShrink: 1 },
  school: { marginTop: 3 },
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
