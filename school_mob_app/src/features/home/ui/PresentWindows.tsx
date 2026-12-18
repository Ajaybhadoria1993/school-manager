/**
 * "I am present" without mistakes (2026-12-08, asked for: "galti se bhi dal sakta hai; leave par ho to message aur checkbox; normal mein bhi are
 * you sure; galti se ho jaye to reason ke saath hatane ka option, 30 min tak"). The windows ask ticks first; the server keeps the same rules.
 */
import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { colors, font, tones } from '@/core/theme/theme';
import { clock12 } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import type { MyDay } from '../model';
import { KeyboardRoom } from '@/shared/ui/KeyboardRoom';

/** The school's clock time of an ISO moment ("8:40 AM"). */
export function indiaClock(iso: string): string {
  const minutes = Math.round((Date.parse(iso) / 60_000 + 330) % 1440);
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return clock12(`${hh}:${mm}`);
}

export function Tick({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <Pressable
      onPress={() => onChange(!on)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      style={styles.tick}
    >
      <View style={[styles.box, on && styles.boxOn]}>
        {on && (
          <Icon name="check" size={14} color={colors.white} stroke={2.8} />
        )}
      </View>
      <AppText size={14} weight={600} style={styles.flex}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function Window({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardRoom>
        <View style={styles.backdrop}>
          <View style={styles.card}>
            <AppText size={17} weight={800} accessibilityRole="header">
              {title}
            </AppText>
            {children}
          </View>
        </View>
      </KeyboardRoom>
    </Modal>
  );
}

/**
 * Asked before marking present (or, with the QR, before the scanner opens on a day of leave): a tick that they are at school, and on a day
 * of leave a second one that they came anyway.
 */
export function MarkPresentWindow({
  day,
  busy,
  action = 'I am present',
  onClose,
  onConfirm,
}: {
  day: MyDay;
  busy: boolean;
  action?: string;
  onClose: () => void;
  onConfirm: (evenOnLeave: boolean) => void;
}) {
  const [here, setHere] = useState(false);
  const [cameAnyway, setCameAnyway] = useState(false);
  const onLeave = !!day.onLeave;
  const ready = here && (!onLeave || cameAnyway);
  return (
    <Window title="Mark yourself present?" onClose={onClose}>
      {onLeave ? (
        <View style={styles.warn} accessibilityRole="alert">
          <AppText size={14} weight={700} color={tones.amber[0]}>
            You are on leave today.
          </AppText>
        </View>
      ) : (
        <AppText size={13} color={colors.muted}>
          Are you sure? The time is kept for the school.
        </AppText>
      )}
      <Tick on={here} onChange={setHere} label="I am at school now" />
      {onLeave && (
        <Tick
          on={cameAnyway}
          onChange={setCameAnyway}
          label="I came to school even though I am on leave"
        />
      )}
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <AppButton title="Cancel" ghost onPress={onClose} />
        </View>
        <View style={styles.flex}>
          <AppButton
            title={action}
            disabled={!ready}
            loading={busy}
            onPress={() => onConfirm(onLeave)}
          />
        </View>
      </View>
    </Window>
  );
}

/** Taking back one's own present mark: why, and a tick. */
export function UndoPresentWindow({
  day,
  busy,
  onClose,
  onConfirm,
}: {
  day: MyDay;
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [sure, setSure] = useState(false);
  const ready = sure && reason.trim().length >= 3;
  const at = day.checkedInTime ? clock12(day.checkedInTime) : '';
  const until = day.undoUntil
    ? ` You can take it back until ${indiaClock(day.undoUntil)}.`
    : '';
  return (
    <Window title="Take back your present?" onClose={onClose}>
      <AppText size={13} color={colors.muted}>
        {`You were marked present at ${at}.${until}`}
      </AppText>
      <TextInput
        value={reason}
        onChangeText={setReason}
        placeholder="Why? Pressed it at home by mistake"
        placeholderTextColor={colors.chevron}
        accessibilityLabel="Why are you taking it back?"
        maxLength={300}
        multiline
        maxFontSizeMultiplier={1.3}
        style={styles.input}
      />
      <Tick on={sure} onChange={setSure} label="I marked present by mistake" />
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <AppButton title="Cancel" ghost onPress={onClose} />
        </View>
        <View style={styles.flex}>
          <AppButton
            title="Take back"
            disabled={!ready}
            loading={busy}
            onPress={() => onConfirm(reason.trim())}
          />
        </View>
      </View>
    </Window>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(8,20,48,0.55)',
  },
  card: {
    borderRadius: 24,
    backgroundColor: colors.white,
    padding: 18,
    gap: 14,
  },
  warn: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: tones.amber[1],
  },
  tick: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  input: {
    ...font(400),
    fontSize: 14,
    color: colors.ink,
    minHeight: 64,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    textAlignVertical: 'top',
  },
  buttons: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
});
