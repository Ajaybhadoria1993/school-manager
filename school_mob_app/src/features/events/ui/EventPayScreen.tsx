/**
 * Take an event's money from one child (docs/events.md): how much (what is still to pay to start), how, and the day. The receipt is the event's
 * own (EV/...), never a fee receipt; once saved it opens as a PDF or goes to the parent on WhatsApp.
 */
import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { colors } from '@/core/theme/theme';
import { todayInIndia } from '@/core/utils/dates';
import { rupees } from '@/features/pages/format';
import { refusalOf } from '@/features/students/admit/api';
import { PaperButtons } from '@/features/accounts/ui/PaperButtons';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { ChoiceField, DateField } from '@/shared/ui/forms';
import { Card, Note } from '@/shared/ui/kit';
import { ToWrong, useRefusals } from '@/shared/ui/scrollTop';
import { PageScreen } from '@/shared/ui/Screen';
import { showToast } from '@/shared/ui/toast';
import { eventsApi } from '../api';
import {
  EVENT_MODES,
  NEEDS_NUMBER,
  checkPay,
  type EventReceipt,
  type Problems,
} from '../model';
import type { TakeMoney } from './EventScreen';

export function EventPayScreen({
  eventId,
  title,
  studentId,
  name,
  owed,
  mobile,
  onBack,
}: TakeMoney & { onBack: () => void }) {
  const client = useQueryClient();
  const today = todayInIndia();
  const [amount, setAmount] = useState(owed > 0 ? String(owed) : '');
  const [mode, setMode] = useState('cash');
  const [reference, setReference] = useState('');
  const [paidOn, setPaidOn] = useState(today);
  const [note, setNote] = useState('');
  const [refusals, refuse] = useRefusals();
  const [problems, setProblems] = useState<Problems>({});
  const [refused, setRefused] = useState<string | null>(null);
  const [saved, setSaved] = useState<EventReceipt | null>(null);

  const save = useMutation({
    mutationFn: (paid: number) =>
      eventsApi.pay(eventId, studentId, {
        amount: paid,
        mode,
        paidOn,
        ...(reference.trim() && { reference: reference.trim() }),
        ...(note.trim() && { note: note.trim() }),
      }),
    onSuccess: r => {
      showToast('Money taken.');
      setSaved(r);
      void client.invalidateQueries({ queryKey: ['events'] });
      void client.invalidateQueries({ queryKey: ['page'] });
    },
    onError: e => {
      const said = refusalOf(e);
      const fields: Problems = {};
      for (const d of said.details) fields[String(d.path)] = String(d.message);
      setProblems(fields);
      refuse();
      setRefused(Object.keys(fields).length ? null : said.message);
    },
  });

  if (saved) {
    return (
      <PageScreen
        key="saved"
        title={`Receipt ${saved.number}`}
        sub={name}
        onBack={onBack}
      >
        <Card style={styles.card}>
          <AppText size={16} weight={700}>
            {`${rupees(saved.amount)} taken from ${name}`}
          </AppText>
          <AppText size={12.5} color={colors.muted}>
            {title}
          </AppText>
          <PaperButtons
            paper={{
              kind: 'event-receipt',
              id: saved.id,
              mobile,
            }}
          />
        </Card>
        <AppButton title="Done" onPress={onBack} />
      </PageScreen>
    );
  }

  const submit = () => {
    const found = checkPay({ amount, mode, reference, paidOn }, owed, today);
    setProblems(found);
    refuse();
    setRefused(null);
    if (Object.keys(found).length === 0) save.mutate(Number(amount));
  };

  return (
    <PageScreen title={`Take money: ${name}`} sub={title} onBack={onBack}>
      <ToWrong refusals={refusals} />
      <Card style={styles.card}>
        <AppText size={13} color={colors.muted}>
          {`Still to pay: ${rupees(owed)}`}
        </AppText>
        <AppTextInput
          label="Amount (₹) *"
          value={amount}
          keyboardType="number-pad"
          maxLength={6}
          onChangeText={t => {
            setAmount(t.replace(/\D/g, ''));
            setProblems(p => ({ ...p, amount: undefined }));
          }}
          error={problems.amount}
        />
        <DateField
          label="Date *"
          value={paidOn}
          onChange={setPaidOn}
          error={problems.paidOn}
        />
        <ChoiceField
          label="Paid by *"
          value={mode}
          options={EVENT_MODES}
          onChange={setMode}
          error={problems.mode}
        />
        {mode !== 'cash' && (
          <AppTextInput
            label={`${
              mode === 'cheque' ? 'Cheque number' : 'Transaction number'
            }${NEEDS_NUMBER.includes(mode) ? ' *' : ''}`}
            value={reference}
            maxLength={60}
            onChangeText={setReference}
            error={problems.reference}
          />
        )}
        <AppTextInput
          label="Note"
          value={note}
          maxLength={200}
          onChangeText={setNote}
          error={problems.note}
        />
      </Card>
      {refused && <Note text={refused} tone="red" />}
      <AppButton
        title={`Take ${rupees(Number(amount) || 0)}`}
        icon="check"
        loading={save.isPending}
        onPress={submit}
      />
    </PageScreen>
  );
}

const styles = StyleSheet.create({ card: { gap: 12 } });
