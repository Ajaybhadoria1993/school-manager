/**
 * The record of a child's marks (2026-12-29, the owner: "record rahe ki kitni baar change kiya hai aur kab, date with time"): "Changed 2 times" under
 * the child's name; tapped, every change with what it was, what it became, who and when. Nothing while the marks were never changed.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors } from '@/core/theme/theme';
import { chatTime, stamp } from '@/core/utils/dates';
import { AppText } from '@/shared/ui/AppText';
import { SheetWindow } from '@/shared/ui/SheetWindow';
import {
  changedText,
  freshTill,
  historyWords,
  timesChanged,
  type Given,
  type MarkLogLine,
} from '../model';

export function MarkHistory({
  name,
  history,
}: {
  name: string;
  history?: MarkLogLine[];
}) {
  const [open, setOpen] = useState(false);
  const times = timesChanged(history);
  if (times === 0) {
    return null;
  }
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`${changedText(times)}: marks of ${name}`}
      >
        <AppText size={11.5} weight={700} color={colors.link}>
          {changedText(times)}
        </AppText>
      </Pressable>
      {open && (
        <SheetWindow title={`Marks of ${name}`} onClose={() => setOpen(false)}>
          {history!.map((h, i) => (
            <View key={i} style={styles.line}>
              <AppText size={13.5} weight={700}>
                {historyWords(h)}
              </AppText>
              <AppText size={12} color={colors.muted}>
                {`${stamp(h.at)} by ${h.by}${
                  h.acceptedBy ? `, accepted by ${h.acceptedBy}` : ''
                }`}
              </AppText>
            </View>
          ))}
        </SheetWindow>
      )}
    </>
  );
}

/** "Change till 10:45 am": the soonest end of the 15 minutes of what is given here. Nothing when none is running. */
export function ChangeTill({ of }: { of: readonly (Given | null | undefined)[] }) {
  const till = freshTill(of);
  return till ? (
    <AppText size={11.5} weight={700} color={colors.orange}>
      {`Change till ${chatTime(till)}`}
    </AppText>
  ) : null;
}

const styles = StyleSheet.create({ line: { gap: 2, paddingVertical: 6 } });
