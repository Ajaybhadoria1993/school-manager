/** Pay one salary slip: the day and how (a transfer or a cheque needs its number). The slip's PDF can be opened afterwards. */
import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { todayInIndia } from '@/core/utils/dates';
import { refusalOf } from '@/features/students/admit/api';
import { rupees } from '@/features/pages/format';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { ChoiceField, DateField } from '@/shared/ui/forms';
import { Card, Note } from '@/shared/ui/kit';
import { ToWrong, useRefusals } from '@/shared/ui/scrollTop';
import { PageScreen } from '@/shared/ui/Screen';
import { showToast } from '@/shared/ui/toast';
import { accountsApi } from '../api';
import { PAY_MODES, checkMoney, type Problems } from '../model';
import { PaperButtons } from './PaperButtons';

export function PaySalaryScreen({
  slipId,
  name,
  net,
  onBack,
}: {
  slipId: string;
  name: string;
  net: number;
  onBack: () => void;
}) {
  const client = useQueryClient();
  const today = todayInIndia();
  const [day, setDay] = useState(today);
  const [mode, setMode] = useState('bank_transfer');
  const [reference, setReference] = useState('');
  const [refusals, refuse] = useRefusals();
  const [problems, setProblems] = useState<Problems>({});
  const [refused, setRefused] = useState<string | null>(null);
  const [paid, setPaid] = useState(false);

  const pay = useMutation({
    mutationFn: () =>
      accountsApi.paySlip(slipId, {
        paidOn: day,
        mode,
        ...(reference.trim() && { reference: reference.trim() }),
      }),
    onSuccess: () => {
      showToast(`Salary of ${name} paid.`);
      setPaid(true);
      void client.invalidateQueries({ queryKey: ['page'] });
    },
    onError: e => {
      const said = refusalOf(e);
      const fields: Problems = {};
      for (const d of said.details) {
        fields[String(d.path) === 'paidOn' ? 'day' : String(d.path)] = String(
          d.message,
        );
      }
      setProblems(fields);
      refuse();
      setRefused(Object.keys(fields).length ? null : said.message);
    },
  });

  const submit = () => {
    // The amount is the slip's own; only the day and how are checked here.
    const found = checkMoney(
      { amount: String(net), day, mode, reference },
      today,
    );
    setProblems(found);
    refuse();
    setRefused(null);
    if (Object.keys(found).length === 0) {
      pay.mutate();
    }
  };

  if (paid) {
    return (
      <PageScreen key="saved" title="Salary paid" sub={name} onBack={onBack}>
        <Card style={styles.card}>
          <AppText size={16} weight={700}>
            {rupees(net)} paid to {name}
          </AppText>
          <PaperButtons paper={{ kind: 'salary-slip', id: slipId }} />
        </Card>
        <AppButton title="Done" onPress={onBack} />
      </PageScreen>
    );
  }

  return (
    <PageScreen title="Pay salary" sub={name} onBack={onBack}>
      <ToWrong refusals={refusals} />
      <Note text={`Net pay ${rupees(net)}`} tone="sky" icon="rupee" />
      <Card style={styles.card}>
        <DateField
          label="Paid on *"
          value={day}
          onChange={setDay}
          error={problems.day}
        />
        <ChoiceField
          label="Paid by *"
          value={mode}
          options={PAY_MODES}
          onChange={setMode}
          error={problems.mode}
        />
        <AppTextInput
          label={mode === 'cheque' ? 'Cheque number' : 'Transaction number'}
          value={reference}
          maxLength={40}
          onChangeText={setReference}
          error={problems.reference}
        />
      </Card>
      {refused && <Note text={refused} tone="red" />}
      <AppButton
        title={`Pay ${rupees(net)}`}
        icon="check"
        loading={pay.isPending}
        onPress={submit}
      />
    </PageScreen>
  );
}

const styles = StyleSheet.create({ card: { gap: 12 } });
