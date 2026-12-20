/** A grade where marks would be: choosing one, and saying what each grade is in per cent (2026-12-20). */
import React, { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, font } from '@/core/theme/theme';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { SheetWindow } from '@/shared/ui/SheetWindow';
import { examsApi } from '../api';
import { GRADE_NAMES, scaleProblem, type GradeRange } from '../model';

export function GradePicker({
  title,
  names,
  scale,
  value,
  onPick,
  onRanges,
  onClose,
}: {
  title: string;
  /** The grades offered. */
  names: string[];
  scale: GradeRange[];
  value: string | null;
  onPick: (grade: string | null) => void;
  /** Left out where the grade is not counted. */
  onRanges?: () => void;
  onClose: () => void;
}) {
  return (
    <SheetWindow title={title} sub="Choose a grade" onClose={onClose}>
      <View style={styles.chips}>
        {names.map(name => {
          const range = scale.find(g => g.name === name);
          const on = name === value;
          return (
            <Pressable
              key={name}
              onPress={() => onPick(name)}
              accessibilityRole="button"
              accessibilityLabel={`Grade ${name}`}
              accessibilityState={{ selected: on }}
              style={[styles.chip, on && styles.chipOn]}
            >
              <AppText size={17} weight={800} color={on ? colors.white : colors.navy}>
                {name}
              </AppText>
              {range && (
                <AppText size={10.5} color={on ? colors.white : colors.muted}>
                  {`${range.from}–${range.to}%`}
                </AppText>
              )}
            </Pressable>
          );
        })}
      </View>
      {value !== null && <AppButton title="Remove grade" ghost onPress={() => onPick(null)} />}
      {onRanges && <AppButton title="Change grade ranges" ghost onPress={onRanges} />}
    </SheetWindow>
  );
}

export function GradeRanges({
  scale,
  onSaved,
  onClose,
}: {
  scale: GradeRange[];
  onSaved: () => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState(() =>
    GRADE_NAMES.map(name => {
      const has = scale.find(g => g.name === name);
      return { name, from: has ? String(has.from) : '', to: has ? String(has.to) : '' };
    }),
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (name: string, key: 'from' | 'to', text: string) => {
    setProblem(null);
    setRows(all =>
      all.map(r => (r.name === name ? { ...r, [key]: text.replace(/[^\d.]/g, '').slice(0, 5) } : r)),
    );
  };

  async function save() {
    const wrong = scaleProblem(rows);
    if (wrong) {
      setProblem(wrong);
      return;
    }
    setSaving(true);
    try {
      await examsApi.saveGradeScale(
        rows
          .filter(r => r.from !== '')
          .map(r => ({ name: r.name, from: Number(r.from), to: Number(r.to) })),
      );
      onSaved();
    } catch (e) {
      setProblem(apiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SheetWindow title="Grade ranges" sub="From and to, out of 100" onClose={onClose}>
      {rows.map(r => (
        <View key={r.name} style={styles.row}>
          <AppText size={15} weight={800} style={styles.name}>
            {r.name}
          </AppText>
          {(['from', 'to'] as const).map(key => (
            <TextInput
              key={key}
              value={r[key]}
              onChangeText={v => set(r.name, key, v)}
              keyboardType="decimal-pad"
              placeholder={key === 'from' ? 'From' : 'To'}
              placeholderTextColor={colors.chevron}
              accessibilityLabel={`${r.name} ${key}`}
              maxFontSizeMultiplier={1.3}
              style={styles.input}
            />
          ))}
        </View>
      ))}
      {problem && (
        <AppText size={12.5} weight={600} color={colors.danger}>
          {problem}
        </AppText>
      )}
      <AppButton title="Save ranges" icon="check" loading={saving} onPress={() => void save()} />
    </SheetWindow>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: {
    width: 70,
    minHeight: 58,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: { backgroundColor: '#1b46b4', borderColor: '#1b46b4' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { width: 34 },
  input: {
    ...font(700),
    flex: 1,
    fontSize: 14,
    color: colors.ink,
    textAlign: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
});
