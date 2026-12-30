/** Boxes of a long form: a choice from a list, a day, a tick. Text boxes are AppTextInput. */
import React, { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { colors, font } from '@/core/theme/theme';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { useChainLink } from './focusChain';
import { KeyboardRoom } from './KeyboardRoom';
import { WrongSpot } from './scrollTop';
import { CalendarWindow } from './CalendarWindow';
import { todayInIndia } from '@/core/utils/dates';

export interface Choice {
  id: string;
  label: string;
}

/** A box that opens a list to choose one from (a search box shows when the list is long). */
export function ChoiceField({
  label,
  value,
  options,
  onChange,
  error,
  placeholder = 'Choose',
  clearable,
}: {
  label: string;
  value: string;
  options: Choice[];
  onChange: (id: string) => void;
  error?: string | null;
  placeholder?: string;
  /** A "None" line that takes the answer away. */
  clearable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState('');
  const chosen = options.find(o => o.id === value);
  const words = find.trim().toLowerCase();
  const shown = words
    ? options.filter(o => o.label.toLowerCase().includes(words))
    : options;
  const close = () => {
    setOpen(false);
    setFind('');
  };
  return (
    <View style={styles.wrap}>
      <WrongSpot on={!!error} />
      <AppText size={12.5} weight={700}>
        {label}
      </AppText>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[styles.box, !!error && styles.wrong]}
      >
        <AppText
          size={14}
          color={chosen ? colors.ink : colors.chevron}
          style={styles.flex}
          numberOfLines={1}
        >
          {chosen?.label ?? placeholder}
        </AppText>
        <AppText size={14} color={colors.muted}>▾</AppText>
      </Pressable>
      {error ? (
        <AppText size={12} weight={600} color={colors.danger}>
          {error}
        </AppText>
      ) : null}
      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={close}
      >
        <KeyboardRoom>
          <Pressable style={styles.scrim} onPress={close} />
          <View style={styles.sheet}>
            <AppText size={15} weight={700}>
              {label}
            </AppText>
            {options.length > 12 && (
              <TextInput
                value={find}
                onChangeText={setFind}
                placeholder="Search"
                placeholderTextColor={colors.chevron}
                accessibilityLabel={`Search ${label}`}
                style={styles.search}
              />
            )}
            <FlatList
              data={shown}
              keyExtractor={o => o.id}
              keyboardShouldPersistTaps="handled"
              ListHeaderComponent={
                clearable && value ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      onChange('');
                      close();
                    }}
                    style={styles.line}
                  >
                    <AppText size={14} color={colors.muted}>
                      None
                    </AppText>
                  </Pressable>
                ) : undefined
              }
              renderItem={({ item }) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  accessibilityState={{ selected: item.id === value }}
                  onPress={() => {
                    onChange(item.id);
                    close();
                  }}
                  style={styles.line}
                >
                  <AppText
                    size={14}
                    weight={item.id === value ? 700 : 400}
                    color={item.id === value ? colors.link : colors.ink}
                    style={styles.flex}
                  >
                    {item.label}
                  </AppText>
                  {item.id === value && (
                    <Icon name="check" size={16} color={colors.link} />
                  )}
                </Pressable>
              )}
            />
          </View>
        </KeyboardRoom>
      </Modal>
    </View>
  );
}

/** Several choices at once, each a chip that is ticked or not. */
export function ChipsField({
  label,
  options,
  values,
  onChange,
  error,
}: {
  label: string;
  options: Choice[];
  values: string[];
  onChange: (ids: string[]) => void;
  error?: string | null;
}) {
  return (
    <View style={styles.wrap}>
      <WrongSpot on={!!error} />
      <AppText size={12.5} weight={700}>
        {label}
      </AppText>
      <View style={styles.chips}>
        {options.map(o => {
          const on = values.includes(o.id);
          return (
            <Pressable
              key={o.id}
              accessibilityRole="button"
              accessibilityLabel={o.label}
              accessibilityState={{ selected: on }}
              onPress={() =>
                onChange(on ? values.filter(v => v !== o.id) : [...values, o.id])
              }
              style={[styles.chip, on && styles.chipOn]}
            >
              <AppText size={13} weight={600} color={on ? colors.white : colors.ink}>
                {o.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      {error ? (
        <AppText size={12} weight={600} color={colors.danger}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const two = (n: string) => n.replace(/\D/g, '').slice(0, 2);

/** "2026-04-23" from the three boxes, or '' until they make a real day. */
function dayFrom(d: string, m: string, y: string): string {
  if (!d || !m || y.length !== 4) {
    return '';
  }
  const iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  const day = new Date(`${iso}T00:00:00.000Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === iso
    ? iso
    : '';
}

/**
 * A day typed as three boxes (day, month, year), or picked on the calendar beside them (2026-12-12): a child's birthday is years
 * back, which a stepper cannot reach. The value is "2026-04-23", or '' while the boxes are not a real day.
 */
export function DateField({
  label,
  value,
  onChange,
  error,
  min,
  off,
}: {
  label: string;
  value: string;
  onChange: (day: string) => void;
  error?: string | null;
  /** The first day the calendar offers. */
  min?: string;
  /** Days the calendar does not offer. */
  off?: (day: string) => boolean;
}) {
  const [y0, m0, d0] = value ? value.split('-') : ['', '', ''];
  const [d, setD] = useState(d0);
  const [m, setM] = useState(m0);
  const [y, setY] = useState(y0);
  const [choosing, setChoosing] = useState(false);
  const dayBox = useRef<React.ComponentRef<typeof TextInput>>(null);
  const monthBox = useRef<React.ComponentRef<typeof TextInput>>(null);
  const yearBox = useRef<React.ComponentRef<typeof TextInput>>(null);
  const dayLink = useChainLink(dayBox);
  const monthLink = useChainLink(monthBox);
  const yearLink = useChainLink(yearBox);
  // A day set from outside (a form cleared, a lookup) shows in the boxes; what is being typed is left alone.
  useEffect(() => {
    if (value && value !== dayFrom(d, m, y)) {
      const [yy, mm, dd] = value.split('-');
      setD(dd);
      setM(mm);
      setY(yy);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const change = (nd: string, nm: string, ny: string) => {
    setD(nd);
    setM(nm);
    setY(ny);
    onChange(dayFrom(nd, nm, ny));
  };
  const partial = !value && (d || m || y);
  return (
    <View style={styles.wrap}>
      <WrongSpot on={!!error} />
      <AppText size={12.5} weight={700}>
        {label}
      </AppText>
      <View style={styles.dateRow}>
        <TextInput
          ref={dayBox}
          {...dayLink}
          value={d}
          onChangeText={t => {
            change(two(t), m, y);
            // Two digits make the day: the month is next.
            if (two(t).length === 2 && d.length < 2) {
              monthBox.current?.focus();
            }
          }}
          placeholder="DD"
          placeholderTextColor={colors.chevron}
          keyboardType="number-pad"
          maxLength={2}
          accessibilityLabel={`${label} day`}
          style={[styles.dateBox, !!error && styles.wrong]}
        />
        <TextInput
          ref={monthBox}
          {...monthLink}
          value={m}
          onChangeText={t => {
            change(d, two(t), y);
            if (two(t).length === 2 && m.length < 2) {
              yearBox.current?.focus();
            }
          }}
          placeholder="MM"
          placeholderTextColor={colors.chevron}
          keyboardType="number-pad"
          maxLength={2}
          accessibilityLabel={`${label} month`}
          style={[styles.dateBox, !!error && styles.wrong]}
        />
        <TextInput
          ref={yearBox}
          {...yearLink}
          value={y}
          onChangeText={t => change(d, m, t.replace(/\D/g, '').slice(0, 4))}
          placeholder="YYYY"
          placeholderTextColor={colors.chevron}
          keyboardType="number-pad"
          maxLength={4}
          accessibilityLabel={`${label} year`}
          style={[styles.dateBox, styles.year, !!error && styles.wrong]}
        />
        <Pressable
          onPress={() => setChoosing(true)}
          accessibilityRole="button"
          accessibilityLabel={`${label} calendar`}
          hitSlop={6}
          style={styles.calendar}
        >
          <Icon name="cal" size={20} color={colors.link} />
        </Pressable>
      </View>
      {choosing && (
        <CalendarWindow
          title={label.replace(/ \*$/, '')}
          days={{ from: value, to: value }}
          today={todayInIndia()}
          min={min}
          off={off}
          single
          onPick={days => {
            setChoosing(false);
            onChange(days.from);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
      {error ? (
        <AppText size={12} weight={600} color={colors.danger}>
          {error}
        </AppText>
      ) : partial && y.length === 4 ? (
        <AppText size={12} weight={600} color={colors.danger}>
          This is not a real day
        </AppText>
      ) : null}
    </View>
  );
}

/** A tick: yes or no. */
export function ToggleRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <View style={styles.toggle}>
      <AppText size={14} weight={600} style={styles.flex}>
        {label}
      </AppText>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={label}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 5 },
  flex: { flex: 1 },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  wrong: { borderColor: colors.danger },
  scrim: { flex: 1, backgroundColor: 'rgba(11,26,61,0.45)' },
  sheet: {
    maxHeight: '70%',
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    gap: 10,
  },
  search: {
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    ...font(400),
    fontSize: 14,
    color: colors.ink,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.link, borderColor: colors.link },
  dateRow: { flexDirection: 'row', gap: 8 },
  dateBox: {
    width: 64,
    minHeight: 48,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    textAlign: 'center',
    ...font(400),
    fontSize: 14,
    color: colors.ink,
  },
  year: { width: 90 },
  calendar: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
  },
});
