/** The building blocks of the design: glass cards, one row per card, pills, tiles. */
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
export function ListRow({
  lead,
  title,
  sub,
  right,
  hot,
  onPress,
}: {
  lead?: React.ReactNode;
  title: string;
  sub?: string | null;
  right?: React.ReactNode;
  hot?: boolean;
  onPress?: () => void;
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
        <AppText size={14} weight={600} numberOfLines={2}>
          {title}
        </AppText>
        {sub ? (
          <AppText size={12} color={colors.muted} numberOfLines={2}>
            {sub}
          </AppText>
        ) : null}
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

export function Stats({
  items,
}: {
  items: { value: string | number; label: string; tone?: Tone }[];
}) {
  return (
    <Card style={styles.stats}>
      {items.map((item, i) => (
        <View
          key={item.label}
          accessible
          accessibilityLabel={`${item.label}: ${item.value}`}
          style={[styles.stat, i > 0 && styles.statDivider]}
        >
          <AppText
            size={21}
            weight={800}
            color={tones[item.tone ?? 'blue'][0]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {item.value}
          </AppText>
          <AppText
            size={11}
            weight={600}
            color={colors.muted}
            numberOfLines={1}
          >
            {item.label}
          </AppText>
        </View>
      ))}
    </Card>
  );
}

export interface Shortcut {
  label: string;
  icon: IconName;
  tone: Tone;
  onPress: () => void;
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
  return (
    <View style={styles.tiles}>
      {items.map(item => (
        <View key={item.label} style={styles.tileCell}>
          <Pressable
            onPress={item.onPress}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            style={state => [styles.tile, pressed(state)]}
          >
            <IconTile icon={item.icon} tone={item.tone} size={44} />
            <AppText size={11} weight={700} style={styles.tileText}>
              {stacked ? item.label.replace(' ', '\n') : item.label}
            </AppText>
          </Pressable>
        </View>
      ))}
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
  rowText: { flex: 1, gap: 2 },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 2,
    paddingTop: 2,
  },
  stats: { flexDirection: 'row', paddingHorizontal: 6 },
  stat: { flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 2 },
  statDivider: { borderLeftWidth: 1, borderLeftColor: 'rgba(15,23,42,0.08)' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', margin: -5 },
  tileCell: { width: '25%', padding: 5 },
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
