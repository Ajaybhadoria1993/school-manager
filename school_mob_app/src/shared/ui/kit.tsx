/** The building blocks of the design: glass cards, one row per card, pills, tiles. */
import { pageOff, useFeaturesOff } from '@/core/features/features';
import React from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { colors, glass, tones, type Tone } from '@/core/theme/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

const pressed = ({ pressed: down }: { pressed: boolean }) =>
  down ? { opacity: 0.7 } : null;

export function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function IconTile({
  icon,
  tone = 'blue',
  size = 42,
}: {
  icon: IconName;
  tone?: Tone;
  size?: number;
}) {
  const [ink, soft] = tones[tone];
  return (
    <View
      style={[
        styles.center,
        { width: size, height: size, borderRadius: 14, backgroundColor: soft },
      ]}
    >
      <Icon name={icon} size={Math.round(size / 2)} color={ink} />
    </View>
  );
}

/** The period number; orange while it is going on. */
export function Badge({ text, hot }: { text: string; hot?: boolean }) {
  return (
    <View
      style={[
        styles.center,
        styles.badge,
        { backgroundColor: hot ? colors.orange : tones.blue[1] },
      ]}
    >
      <AppText size={13} weight={700} color={hot ? colors.ink : colors.navy}>
        {text}
      </AppText>
    </View>
  );
}

export function Pill({ text, tone = 'blue' }: { text: string; tone?: Tone }) {
  const [ink, soft] = tones[tone];
  return (
    <View style={[styles.pill, { backgroundColor: soft }]}>
      <AppText size={12} weight={700} color={ink} numberOfLines={1}>
        {text}
      </AppText>
    </View>
  );
}

export function Chevron() {
  return <Icon name="next" size={16} stroke={2} color={colors.chevron} />;
}

/** One card per line. */
/** The class and the day a row or a page is about, standing out. */
export function ClassAndDay({ of, day }: { of?: string; day?: string }) {
  return of || day ? (
    <View style={styles.rowChips}>
      {of ? (
        <View style={[styles.rowDay, styles.rowOf]}>
          <Icon name="users" size={13} color={tones.violet[0]} stroke={2.2} />
          <AppText size={12.5} weight={700} color={tones.violet[0]}>
            {of}
          </AppText>
        </View>
      ) : null}
      {day ? (
        <View style={styles.rowDay}>
          <Icon name="cal" size={13} color={tones.blue[0]} stroke={2.2} />
          <AppText size={12.5} weight={700} color={tones.blue[0]}>
            {day}
          </AppText>
        </View>
      ) : null}
    </View>
  ) : null;
}

export function ListRow({
  lead,
  title,
  beside,
  of,
  day,
  sub,
  right,
  hot,
  onPress,
  bar,
}: {
  lead?: React.ReactNode;
  title: string;
  /** Right after the title (a student's RTE / BPL tag). */
  beside?: React.ReactNode;
  /** The class it is of, highlighted under the title. */
  of?: string;
  /** The day it is about, highlighted under the title. */
  day?: string;
  sub?: string | null;
  right?: React.ReactNode;
  hot?: boolean;
  onPress?: () => void;
  /** A bar under the words: a share (0 to 1) of the longest. */
  bar?: number;
}) {
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={state => [styles.row, hot && styles.rowHot, pressed(state)]}
    >
      {lead}
      <View style={styles.rowText}>
        {beside ? (
          <View style={styles.titleLine}>
            <AppText size={14} weight={600} numberOfLines={2} style={styles.titleText}>
              {title}
            </AppText>
            {beside}
          </View>
        ) : (
          <AppText size={14} weight={600} numberOfLines={2}>
            {title}
          </AppText>
        )}
        <ClassAndDay of={of} day={day} />
        {sub ? (
          <AppText size={12} color={colors.muted} numberOfLines={2}>
            {sub}
          </AppText>
        ) : null}
        {bar === undefined ? null : (
          <View style={styles.barTrack}>
            <View
              style={[
                styles.barFill,
                { width: `${Math.min(1, bar) * 100}%`, backgroundColor: tones.blue[0] },
              ]}
            />
          </View>
        )}
      </View>
      {right ?? (onPress ? <Chevron /> : null)}
    </Pressable>
  );
}

export function SectionTitle({
  title,
  link,
  onPress,
}: {
  title: string;
  link?: string;
  onPress?: () => void;
}) {
  return (
    <View style={styles.sectionTitle}>
      <AppText size={16} weight={700} accessibilityRole="header">
        {title}
      </AppText>
      {link ? (
        <Pressable onPress={onPress} hitSlop={10} accessibilityRole="link">
          <AppText size={13} weight={600} color={colors.link}>
            {link} →
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A figure: what it is, how much, and how it moved. */
export interface StatItem {
  label: string;
  value: string | number;
  tone?: Tone;
  /** Left out: one that suits the tone, a wallet or a note for money. */
  icon?: IconName;
  /** "↑ 12% vs last week": which way it went, by how much, and whether that is welcome. */
  change?: { up?: boolean; by: string; good?: boolean; versus: string } | null;
  /** A line under the figure ("Due on 10 Jan 2027"). */
  note?: string;
  /** A tinted card across the line with a pill at its right ("In Balance"). */
  pill?: { text: string; good: boolean };
}

/** An amount in a card is written in full, with the paise (2026-12-12, owner's picture); anything else stays as it is. */
export const fullAmount = (value: string | number): string => {
  const text = String(value);
  return /^-?₹[\d,]+$/.test(text) ? `${text}.00` : text;
};

const MONEY_ICON: Record<Tone, IconName> = {
  blue: 'wallet',
  green: 'wallet',
  amber: 'banknote',
  red: 'banknote',
  sky: 'wallet',
  violet: 'cal',
  grey: 'wallet',
};
const COUNT_ICON: Record<Tone, IconName> = {
  blue: 'chart',
  green: 'check',
  amber: 'clock',
  red: 'userx',
  sky: 'users',
  violet: 'cal',
  grey: 'users',
};

function StatCard({ item, wide }: { item: StatItem; wide: boolean }) {
  const shown = fullAmount(item.value);
  const money = /^-?₹/.test(shown);
  const tone = item.tone ?? 'blue';
  const icon = item.icon ?? (money ? MONEY_ICON : COUNT_ICON)[tone];
  const tint = item.pill ? tones[item.pill.good ? 'green' : 'red'] : null;
  const change = item.change;
  return (
    <View
      accessible
      accessibilityLabel={`${item.label}: ${shown}`}
      style={[
        styles.stat,
        wide ? styles.statWide : styles.statHalf,
        tint && { backgroundColor: tint[1] },
      ]}
    >
      <IconTile icon={icon} tone={tone} size={wide ? 44 : 36} />
      <View style={styles.flex}>
        <AppText size={11.5} color={colors.muted}>
          {item.label}
        </AppText>
        <AppText
          size={wide ? 22 : 17}
          weight={800}
          color={tint ? tint[0] : colors.ink}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
        >
          {shown}
        </AppText>
        {change ? (
          <View style={styles.change}>
            <AppText
              size={11}
              weight={700}
              color={
                change.good === undefined
                  ? colors.muted
                  : change.good
                  ? tones.green[0]
                  : tones.amber[0]
              }
            >
              {change.up === undefined
                ? change.by
                : `${change.up ? '↑' : '↓'} ${change.by}`}
            </AppText>
            <AppText size={11} color={colors.muted}>
              {change.versus}
            </AppText>
          </View>
        ) : null}
        {item.note ? (
          <AppText size={11} color={colors.muted}>
            {item.note}
          </AppText>
        ) : null}
      </View>
      {item.pill && tint ? (
        <View style={styles.statPill}>
          <Icon
            name={item.pill.good ? 'check' : 'close'}
            size={14}
            stroke={2.6}
            color={tint[0]}
          />
          <AppText size={12} weight={700} color={tint[0]}>
            {item.pill.text}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

/** Figures as cards, two on a line; one left over at the end takes the whole line. */
export function Stats({ items }: { items: StatItem[] }) {
  return (
    <View style={styles.stats}>
      {items.map((item, i) => (
        <StatCard
          key={item.label}
          item={item}
          wide={i === items.length - 1 && items.length % 2 === 1}
        />
      ))}
    </View>
  );
}

export interface Shortcut {
  label: string;
  icon: IconName;
  tone: Tone;
  onPress: () => void;
  /** The page it opens (its menu title): greyed when that feature is switched off. */
  page?: string;
  /** How many wait there, on the icon. */
  count?: number;
}

/**
 * Shortcuts, four across. `stacked`: a name of two words is written one word under the other (a menu where some names ran on one line and
 * some on two looked untidy); every tile starts its name right under its icon, so the icons and names line up.
 */
export function Tiles({
  items,
  stacked = false,
}: {
  items: Shortcut[];
  stacked?: boolean;
}) {
  const off = useFeaturesOff();
  return (
    <View style={styles.tiles}>
      {items.map(item => {
        const dead = !!item.page && pageOff(item.page, off);
        return (
        <View key={item.label} style={styles.tileCell}>
          <Pressable
            onPress={item.onPress}
            disabled={dead}
            accessibilityState={{ disabled: dead }}
            accessibilityRole="button"
            accessibilityLabel={
              item.count ? `${item.label}, ${item.count} waiting` : item.label
            }
            style={state => [styles.tile, pressed(state), dead && styles.tileOff]}
          >
            <View>
              <IconTile
                icon={item.icon}
                tone={dead ? 'grey' : item.tone}
                size={44}
              />
              {item.count ? (
                <View style={styles.tileCount}>
                  <AppText size={10.5} weight={800} color={colors.white}>
                    {item.count > 99 ? '99+' : item.count}
                  </AppText>
                </View>
              ) : null}
            </View>
            <AppText size={11} weight={700} style={styles.tileText}>
              {stacked ? item.label.replace(' ', '\n') : item.label}
            </AppText>
          </Pressable>
        </View>
        );
      })}
    </View>
  );
}

export function Note({
  text,
  tone = 'amber',
  icon = 'bell',
}: {
  text: string;
  tone?: Tone;
  icon?: IconName;
}) {
  const [ink, soft] = tones[tone];
  return (
    <View style={[styles.note, { backgroundColor: soft }]}>
      <Icon name={icon} size={18} color={ink} />
      <AppText size={12.5} weight={600} color={ink} style={styles.flex}>
        {text}
      </AppText>
    </View>
  );
}

export function Progress({
  label,
  value,
  percent,
}: {
  label: string;
  value: string;
  percent: number;
}) {
  return (
    <View style={styles.progress}>
      <View style={styles.progressHead}>
        <AppText size={13} weight={700}>
          {label}
        </AppText>
        <AppText size={13} weight={700} color={colors.link}>
          {value}
        </AppText>
      </View>
      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            { width: `${Math.max(0, Math.min(100, percent))}%` },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  titleText: { flexShrink: 1 },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  card: { ...glass, borderRadius: 22, padding: 14 },
  badge: { width: 42, height: 42, borderRadius: 14 },
  pill: {
    minHeight: 26,
    paddingHorizontal: 12,
    borderRadius: 999,
    justifyContent: 'center',
  },
  rowChips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 6 },
  rowOf: { backgroundColor: tones.violet[1] },
  rowDay: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    marginVertical: 2,
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: tones.blue[1],
  },
  row: {
    ...glass,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 62,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 20,
  },
  rowHot: {
    borderWidth: 1.5,
    borderColor: colors.orange,
    backgroundColor: 'rgba(255,248,236,0.95)',
  },
  barTrack: {
    height: 5,
    borderRadius: 3,
    marginTop: 5,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  barFill: { height: 5, borderRadius: 3 },
  rowText: { flex: 1, gap: 2 },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 2,
    paddingTop: 2,
  },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: {
    ...glass,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 18,
  },
  statHalf: { width: '47%', flexGrow: 1 },
  statWide: { width: '100%' },
  statPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: colors.white,
  },
  change: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 4 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', margin: -5 },
  tileCell: { width: '25%', padding: 5 },
  tileOff: { opacity: 0.45 },
  tileCount: {
    position: 'absolute',
    top: -5,
    right: -7,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.danger,
  },
  tile: {
    ...glass,
    flex: 1,
    alignItems: 'center',
    gap: 7,
    paddingVertical: 11,
    paddingHorizontal: 2,
    borderRadius: 20,
  },
  tileText: { textAlign: 'center', lineHeight: 14 },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  progress: { gap: 6 },
  progressHead: { flexDirection: 'row', justifyContent: 'space-between' },
  progressTrack: {
    height: 8,
    borderRadius: 99,
    backgroundColor: '#e3e9f6',
    overflow: 'hidden',
  },
  progressFill: { height: 8, borderRadius: 99, backgroundColor: '#2563eb' },
});
