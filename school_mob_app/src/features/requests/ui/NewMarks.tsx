/** The new marks of a request (2027-01-01, the owner): the school admin accepts this number, and it is saved as they accept. */
import React from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { colors, font, tones } from '@/core/theme/theme';
import { shortDay } from '@/core/utils/dates';
import { AppText } from '@/shared/ui/AppText';
import { askAbsent } from '@/shared/ui/askFirst';
import {
  allAbsent,
  lineAbsent,
  marksWords,
  markText,
  withAbsent,
  type AskedMarks,
  type Box,
  type Entry,
} from '@/features/exams/model';

const EMPTY: Box = { marks: '', grade: null };

function Chip({
  text,
  on,
  label,
  red,
  disabled = false,
  onPress,
}: {
  text: string;
  on: boolean;
  label: string;
  red?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={red ? 'checkbox' : 'button'}
      accessibilityState={red ? { checked: on, disabled } : { selected: on, disabled }}
      accessibilityLabel={label}
      style={[styles.chip, on && (red ? styles.chipRed : styles.chipOn)]}
    >
      <AppText
        size={13}
        weight={700}
        color={on ? (red ? tones.red[0] : colors.white) : colors.muted}
      >
        {text}
      </AppText>
    </Pressable>
  );
}

export function NewMarks({
  of,
  entry,
  onChange,
}: {
  of: AskedMarks;
  entry: Entry;
  onChange: (next: Entry) => void;
}) {
  const { student, lines, outOf, scale, byGrade } = of;
  const lined = lines.length > 0;
  const away = allAbsent(entry, lines);

  const boxOf = (
    name: string,
    box: Box,
    max: number | null,
    shut: boolean,
    write: (next: Box) => void,
  ) =>
    byGrade || max === null ? (
      <View style={styles.row}>
        {scale.map(g => (
          <Chip
            key={g.name}
            text={g.name}
            on={box.grade === g.name}
            label={`${name}: grade ${g.name}`}
            disabled={shut}
            onPress={() => write({ marks: '', grade: g.name })}
          />
        ))}
      </View>
    ) : (
      <TextInput
        value={shut ? '' : box.marks}
        editable={!shut}
        onChangeText={v => write({ marks: markText(v), grade: null })}
        placeholder={box.grade ?? '-'}
        placeholderTextColor={colors.chevron}
        keyboardType="decimal-pad"
        accessibilityLabel={name}
        maxFontSizeMultiplier={1.3}
        style={[
          styles.box,
          shut && styles.off,
          !shut && box.marks !== '' && Number(box.marks) > max && styles.wrong,
        ]}
      />
    );

  return (
    <View style={styles.all}>
      <AppText size={13} color={colors.muted}>
        Now:{' '}
        <AppText size={13} weight={700}>
          {marksWords(student, outOf)}
        </AppText>
      </AppText>
      {lined ? (
        lines.map((line, i) => {
          const box = entry.parts?.[i] ?? EMPTY;
          const write = (next: Box) =>
            onChange({
              ...entry,
              absent: false,
              parts: lines.map((_, k) =>
                k === i ? next : entry.parts?.[k] ?? EMPTY,
              ),
            });
          return (
            <View key={line.name} style={styles.line}>
              <AppText size={12.5} weight={700}>
                {`${line.max === null ? line.name : `${line.name} / ${line.max}`}${
                  line.opens ? ` · from ${shortDay(line.opens)}` : ''
                }`}
              </AppText>
              {!line.opens && (
                <View style={styles.row}>
                  {boxOf(`New ${line.name}`, box, line.max, !!box.absent, write)}
                  <Chip
                    text="Absent"
                    red
                    on={!!box.absent}
                    label={`Absent in ${line.name}`}
                    onPress={() =>
                      askAbsent(
                        student.name,
                        !box.absent,
                        () => write(lineAbsent(box, !box.absent)),
                        line.name,
                      )
                    }
                  />
                </View>
              )}
            </View>
          );
        })
      ) : (
        <View style={styles.line}>
          <AppText size={12.5} weight={700}>
            {byGrade ? 'New grade' : `New marks${outOf ? ` / ${outOf}` : ''}`}
          </AppText>
          <View style={styles.row}>
            {boxOf(
              byGrade ? 'New grade' : 'New marks',
              { marks: entry.marks, grade: entry.grade ?? null },
              // With no "out of" a number is still a number.
              byGrade ? null : outOf ?? 1000,
              entry.absent,
              next => onChange({ ...entry, ...next, absent: false }),
            )}
            <Chip
              text="Absent"
              red
              on={away}
              label="Absent"
              onPress={() =>
                askAbsent(student.name, !away, () =>
                  onChange(withAbsent(entry, !away, lines)),
                )
              }
            />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: 10 },
  line: { gap: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  box: {
    ...font(700),
    fontSize: 16,
    color: colors.ink,
    width: 92,
    textAlign: 'center',
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  off: { backgroundColor: '#f2f5fb', color: colors.muted },
  wrong: { borderColor: colors.danger },
  chip: {
    minWidth: 42,
    height: 42,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: { backgroundColor: '#1b46b4', borderColor: '#1b46b4' },
  chipRed: { backgroundColor: tones.red[1], borderColor: tones.red[0] },
});
