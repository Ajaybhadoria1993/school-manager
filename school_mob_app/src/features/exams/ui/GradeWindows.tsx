/** A grade where marks would be: choosing one of the school's grades (2026-12-22, the school admin sets them). */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors } from '@/core/theme/theme';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Card } from '@/shared/ui/kit';
import { SheetWindow } from '@/shared/ui/SheetWindow';
import type { GradeRange } from '../model';

export function GradePicker({
  title,
  scale,
  counted,
  value,
  onPick,
  onClose,
}: {
  title: string;
  /** The school's grades, best first. */
  scale: GradeRange[];
  /** Whether the grade counts as marks: its range is then said. */
  counted: boolean;
  value: string | null;
  onPick: (grade: string | null) => void;
  onClose: () => void;
}) {
  return (
    <SheetWindow title={title} sub="Choose a grade" onClose={onClose}>
      <View style={styles.chips}>
        {scale.map(({ name, from, to }) => {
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
              {counted && (
                <AppText size={10.5} color={on ? colors.white : colors.muted}>
                  {`${from}–${to}%`}
                </AppText>
              )}
            </Pressable>
          );
        })}
      </View>
      {value !== null && <AppButton title="Remove grade" ghost onPress={() => onPick(null)} />}
    </SheetWindow>
  );
}

/** Which grade is for how many per cent: on top of the sheet where grades are given (2027-01-01, the owner). */
export function GradeKey({ scale }: { scale: GradeRange[] }) {
  return (
    <Card style={styles.key}>
      <AppText size={13} weight={700}>
        Grades
      </AppText>
      <View style={styles.keyRow}>
        {scale.map(g => (
          <View key={g.name} style={styles.keyChip} accessible accessibilityLabel={`${g.name}: ${g.from} to ${g.to}%`}>
            <AppText size={13} weight={800} color={colors.navy}>
              {g.name}
            </AppText>
            <AppText size={11.5} color={colors.muted}>
              {`${g.from}–${g.to}%`}
            </AppText>
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  key: { gap: 8 },
  keyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  keyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 10,
    backgroundColor: '#eef3ff',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: {
    minWidth: 70,
    minHeight: 58,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: { backgroundColor: '#1b46b4', borderColor: '#1b46b4' },
});
