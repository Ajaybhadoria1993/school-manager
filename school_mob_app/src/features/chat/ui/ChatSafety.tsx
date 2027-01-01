/**
 * What one can do about somebody who writes badly (docs/chat.md > Report and block): report or block the person, report or hide one message. Each
 * is a button with its own name, as Google Play asks.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors } from '@/core/theme/theme';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { SheetWindow } from '@/shared/ui/SheetWindow';
import { showToast } from '@/shared/ui/toast';
import { useChatSafety, useReportChat } from '../safety';
import {
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  type ChatMessage,
  type ChatPerson,
} from '../model';

/** Which window is open: about the person, about one message, or the report itself (no message: about the person). */
export type SafetyWindow =
  | { about: 'person' }
  | { about: 'message'; message: ChatMessage }
  | { about: 'report'; message: ChatMessage | null };

/** A window covers the toast at the foot, so what went wrong is said inside it. */
function Problem({ error }: { error: unknown }) {
  return error ? (
    <AppText size={13} weight={600} color={colors.danger}>
      {apiErrorMessage(error)}
    </AppText>
  ) : null;
}

const Quote = ({ text }: { text: string }) => (
  <View style={styles.quote}>
    <AppText size={13.5} numberOfLines={6}>
      {text}
    </AppText>
  </View>
);

function ReportWindow({
  person,
  message,
  onClose,
}: {
  person: ChatPerson;
  message: ChatMessage | null;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const report = useReportChat(person.userId);
  const send = () =>
    report.mutate(
      { reason, note: note.trim(), ...(message && { messageId: message.id }) },
      {
        onSuccess: () => {
          onClose();
          showToast('Your report is sent.');
        },
      },
    );
  return (
    <SheetWindow
      title={message ? 'Report this message' : 'Report this person'}
      sub={person.name}
      onClose={onClose}
    >
      {message && <Quote text={message.text} />}
      <AppText size={13} color={colors.muted}>
        {person.canBlock
          ? 'The admin and the principal of the school will see it.'
          : 'The EduCentrex team will see it, and the others who run the school.'}
        {` ${person.name} is not told.`}
      </AppText>
      <AppText size={12.5} weight={700}>
        What is wrong?
      </AppText>
      <View accessibilityRole="radiogroup" style={styles.reasons}>
        {REPORT_REASONS.map(({ key, label }) => {
          const on = key === reason;
          return (
            <Pressable
              key={key}
              onPress={() => setReason(key)}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityState={{ checked: on }}
              style={[styles.reason, on && styles.reasonOn]}
            >
              <AppText
                size={13.5}
                weight={600}
                color={on ? colors.white : colors.ink}
              >
                {label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <AppTextInput
        label="Anything to add (optional)"
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={REPORT_NOTE_MAX}
      />
      <Problem error={report.error} />
      <AppButton
        title="Send report"
        icon="flag"
        onPress={send}
        disabled={!reason}
        loading={report.isPending}
      />
    </SheetWindow>
  );
}

export function ChatSafety({
  person,
  window,
  onWindow,
}: {
  person: ChatPerson;
  window: SafetyWindow;
  onWindow: (next: SafetyWindow | null) => void;
}) {
  const { block, hide } = useChatSafety(person.userId);
  const close = () => onWindow(null);

  if (window.about === 'report') {
    return (
      <ReportWindow
        person={person}
        message={window.message}
        onClose={close}
      />
    );
  }
  if (window.about === 'message') {
    const { message } = window;
    const hidden = message.gone === 'hidden';
    return (
      <SheetWindow
        title={hidden ? 'You hid this message' : 'This message'}
        sub={person.name}
        onClose={close}
      >
        {!hidden && (
          <>
            <Quote text={message.text} />
            <AppButton
              title="Report this message"
              icon="flag"
              ghost
              onPress={() => onWindow({ about: 'report', message })}
            />
          </>
        )}
        <AppButton
          title={hidden ? 'Show this message' : 'Hide this message'}
          icon="eye"
          ghost
          loading={hide.isPending}
          onPress={() =>
            hide.mutate({ id: message.id, hidden: !hidden }, { onSuccess: close })
          }
        />
        <Problem error={hide.error} />
      </SheetWindow>
    );
  }
  return (
    <SheetWindow title={person.name} sub={person.roleLabel} onClose={close}>
      <AppButton
        title="Report this person"
        icon="flag"
        ghost
        onPress={() => onWindow({ about: 'report', message: null })}
      />
      {person.canBlock ? (
        <AppButton
          title={person.blocked ? 'Unblock this person' : 'Block this person'}
          icon="ban"
          ghost
          loading={block.isPending}
          onPress={() =>
            block.mutate(!person.blocked, {
              onSuccess: () => {
                close();
                showToast(
                  person.blocked
                    ? `${person.name} is unblocked.`
                    : `${person.name} is blocked. Neither of you can write until you unblock them.`,
                );
              },
            })
          }
        />
      ) : (
        <AppText size={13} color={colors.muted}>
          The admin and the principal of the school cannot be blocked.
        </AppText>
      )}
      <Problem error={block.error} />
      <AppText size={12.5} color={colors.muted}>
        To report or hide one message, press the three dots beside it.
      </AppText>
    </SheetWindow>
  );
}

const styles = StyleSheet.create({
  quote: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: colors.page,
  },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  reason: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  reasonOn: { backgroundColor: colors.link, borderColor: colors.link },
});
