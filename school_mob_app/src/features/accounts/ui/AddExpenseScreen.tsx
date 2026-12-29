/** Write an expense: the day, what it was for, who was paid, how much and how. The voucher (a PDF) is offered once it is saved. */
import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
import { EXPENSE_MODES, amountOf, checkMoney, type Problems } from '../model';
import { PaperButtons } from './PaperButtons';

export function AddExpenseScreen({ onBack }: { onBack: () => void }) {
  const client = useQueryClient();
  const today = todayInIndia();
  const options = useQuery({
    queryKey: ['expenses', 'options'],
    queryFn: accountsApi.options,
  });
  const [day, setDay] = useState(today);
  const [head, setHead] = useState('');
  const [title, setTitle] = useState('');
  const [vendor, setVendor] = useState('');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('cash');
  const [reference, setReference] = useState('');
  const [bill, setBill] = useState('');
  const [note, setNote] = useState('');
  const [refusals, refuse] = useRefusals();
  const [problems, setProblems] = useState<Problems>({});
  const [refused, setRefused] = useState<string | null>(null);
  const [saved, setSaved] = useState<{
    id: string;
    number: string;
    amount: number;
  } | null>(null);

  const save = useMutation({
    mutationFn: (spent: number) =>
      accountsApi.addExpense({
        date: day,
        head,
        title: title.trim(),
        amount: spent,
        mode,
        ...(vendor && { vendorId: vendor }),
        ...(reference.trim() && { reference: reference.trim() }),
        ...(bill.trim() && { billNumber: bill.trim() }),
        ...(note.trim() && { note: note.trim() }),
      }),
    onSuccess: (r, spent) => {
      showToast(`Expense ${r.number} saved.`);
      setSaved({ id: r.id, number: r.number, amount: spent });
      void client.invalidateQueries({ queryKey: ['page'] });
    },
    onError: e => {
      const said = refusalOf(e);
      const fields: Problems = {};
      for (const d of said.details) {
        const key =
          String(d.path) === 'date'
            ? 'day'
            : String(d.path) === 'billNumber'
            ? 'bill'
            : String(d.path);
        fields[key] = String(d.message);
      }
      setProblems(fields);
      refuse();
      setRefused(Object.keys(fields).length ? null : said.message);
    },
  });

  const submit = () => {
    const found: Problems = checkMoney({ amount, day, mode, reference }, today);
    if (!head) {
      found.head = 'Choose what it was for';
    }
    if (!title.trim()) {
      found.title = 'Write the details';
    }
    setProblems(found);
    refuse();
    setRefused(null);
    const spent = amountOf(amount);
    if (Object.keys(found).length === 0 && spent !== null) {
      save.mutate(spent);
    }
  };

  if (saved) {
    return (
      <PageScreen key="saved" title="Expense saved" sub={saved.number} onBack={onBack}>
        <Card style={styles.card}>
          <AppText size={16} weight={700}>
            {rupees(saved.amount)} written
          </AppText>
          <PaperButtons paper={{ kind: 'expense-voucher', id: saved.id }} />
        </Card>
        <AppButton title="Done" onPress={onBack} />
      </PageScreen>
    );
  }

  return (
    <PageScreen title="Add expense" onBack={onBack}>
      <ToWrong refusals={refusals} />
      <Card style={styles.card}>
        <DateField
          label="Date *"
          value={day}
          onChange={setDay}
          error={problems.day}
        />
        <ChoiceField
          label="Spent on *"
          value={head}
          options={(options.data?.heads ?? []).map(h => ({ id: h, label: h }))}
          onChange={setHead}
          error={problems.head}
        />
        <AppTextInput
          label="Details *"
          value={title}
          maxLength={120}
          placeholder="October electricity bill"
          onChangeText={setTitle}
          error={problems.title}
        />
        <ChoiceField
          label="Paid to"
          value={vendor}
          clearable
          placeholder="No vendor"
          options={(options.data?.vendors ?? []).map(v => ({
            id: v.id,
            label: v.name,
          }))}
          onChange={setVendor}
          error={problems.vendorId}
        />
        <AppTextInput
          label="Amount (₹) *"
          value={amount}
          keyboardType="decimal-pad"
          onChangeText={setAmount}
          error={problems.amount}
        />
        <ChoiceField
          label="Paid by *"
          value={mode}
          options={EXPENSE_MODES}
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
        <AppTextInput
          label="Bill number"
          value={bill}
          maxLength={40}
          onChangeText={setBill}
          error={problems.bill}
        />
        <AppTextInput
          label="Note"
          value={note}
          maxLength={300}
          onChangeText={setNote}
          error={problems.note}
        />
      </Card>
      {refused && <Note text={refused} tone="red" />}
      <AppButton
        title="Save expense"
        icon="check"
        loading={save.isPending}
        onPress={submit}
      />
    </PageScreen>
  );
}

const styles = StyleSheet.create({ card: { gap: 12 } });
