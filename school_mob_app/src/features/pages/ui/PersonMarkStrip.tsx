/**
 * P · A · L · H · Lv under a teacher's or a staff member's name on one day of Teacher / Staff attendance (as the website's sheet, 2026-12-26):
 * P and L save at once, A, H and Lv ask the reason first (a leave its days too). A day they marked themselves is lit and cannot be changed.
 * Undo takes the school's last mark of the day back. Then the page reads again.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, tones } from '@/core/theme/theme';
import { MARK_LETTER, type Mark } from '@/features/attendance/model';
import {
  askMark,
  asksFirst,
  isLit,
  marksShown,
  sendMark,
  undoMark,
  type PersonMarks,
} from '@/features/attendance/personMarks';
import { AppText } from '@/shared/ui/AppText';
import { askFirst } from '@/shared/ui/askFirst';
import { AskWindow, type AskSpec } from '@/shared/ui/AskWindow';
import { Icon } from '@/shared/ui/Icon';
import { showToast } from '@/shared/ui/toast';

const WORD: Record<Mark, string> = {
  present: 'Present',
  absent: 'Absent',
  late: 'Late',
  half_day: 'Half day',
  leave: 'Leave',
};

const TONE = {
  present: 'green',
  absent: 'red',
  late: 'amber',
  half_day: 'violet',
  leave: 'sky',
} as const satisfies Record<Mark, keyof typeof tones>;

export function PersonMarkStrip({ marks }: { marks: PersonMarks }) {
  const client = useQueryClient();
  const [spec, setSpec] = useState<AskSpec | null>(null);
  const after = () => void client.invalidateQueries({ queryKey: ['page'] });
  const save = useMutation({
    mutationFn: (mark: 'present' | 'late' | 'undo') =>
      mark === 'undo' ? undoMark(marks) : sendMark(marks, mark),
    onSuccess: (_, mark) => {
      showToast(mark === 'undo' ? 'Mark taken back' : `${WORD[mark]} saved`);
      after();
    },
    onError: e => showToast(apiErrorMessage(e), true),
  });
  const busy = save.isPending;
  const press = (m: Mark) => {
    if (asksFirst(m)) {
      setSpec(askMark(marks, m));
    } else if (!marks.lit) {
      // The first mark of the day is one tap; over a mark already there it asks (2027-01-01, the owner).
      save.mutate(m as 'present' | 'late');
    } else if (marks.lit !== m) {
      askFirst(
        `${marks.name} will be marked ${WORD[
          m
        ].toLowerCase()} in place of ${WORD[marks.lit].toLowerCase()}.`,
        'Yes, change',
        () => save.mutate(m as 'present' | 'late'),
      );
    }
  };
  return (
    <View style={styles.box}>
      <View style={styles.row}>
        {marksShown(marks).map(m => {
          const on = isLit(marks.lit, m);
          const [ink, soft] = tones[TONE[m]];
          return (
            <Pressable
              key={m}
              disabled={marks.own || busy}
              onPress={() => press(m)}
              accessibilityRole="button"
              accessibilityLabel={`${WORD[m]} of ${marks.name}`}
              accessibilityState={{ selected: on, disabled: marks.own || busy }}
              style={[
                styles.mark,
                on && { backgroundColor: soft, borderColor: ink },
                marks.own && !on && styles.dim,
                busy && styles.dim,
              ]}
            >
              <AppText size={12} weight={800} color={on ? ink : colors.muted}>
                {MARK_LETTER[m]}
              </AppText>
            </Pressable>
          );
        })}
        {marks.canUndo && (
          <Pressable
            disabled={busy}
            onPress={() =>
              askFirst(
                `The last mark of ${marks.name} will be taken back.`,
                'Yes, undo',
                () => save.mutate('undo'),
              )
            }
            accessibilityRole="button"
            accessibilityLabel={`Undo the last mark of ${marks.name}`}
            style={[styles.mark, styles.undo, busy && styles.dim]}
          >
            <Icon name="back" size={13} color={colors.muted} />
            <AppText size={12} weight={700} color={colors.muted}>
              Undo
            </AppText>
          </Pressable>
        )}
      </View>
      {marks.reason && (
        <AppText size={12} color={colors.muted} numberOfLines={2}>
          {marks.reason}
        </AppText>
      )}
      {spec && (
        <AskWindow
          spec={spec}
          onClose={() => {
            setSpec(null);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 6, paddingHorizontal: 4, paddingBottom: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  mark: {
    minWidth: 38,
    height: 36,
    paddingHorizontal: 8,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  undo: { flexDirection: 'row', gap: 4 },
  dim: { opacity: 0.45 },
});
