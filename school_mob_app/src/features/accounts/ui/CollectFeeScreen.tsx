/**
 * Take a fee payment for a student: how much, the day, how it was paid. The server puts the money on the oldest fees first and makes the receipt;
 * the screen then offers the receipt as a PDF, on WhatsApp, or in the parents' app, so the family has the invoice at once.
 * Same rules as the website's Collect fee (docs/fees.md, 2026-12-07): one key per screen so a second press makes no second receipt; only the
 * school admin and the principal write an earlier day; a cheque counts when cleared; more than is owed is kept as advance only when asked.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/core/session/sessionStore';
import { colors } from '@/core/theme/theme';
import { FULL_ACCESS_ROLES } from '@/core/utils/permissions';
import { refusalOf } from '@/features/students/admit/api';
import { fullDay, rupees } from '@/features/pages/format';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { ChoiceField, DateField, ToggleRow } from '@/shared/ui/forms';
import { Card, Note, Stats } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { accountsApi } from '../api';
import {
  CLEARED_LATER,
  FEE_MODES,
  amountOf,
  checkMoney,
  newPaymentKey,
  payPlan,
  receiptWords,
  type FeeAccount,
  type Problems,
  nowLines,
} from '../model';
import { FeeFacts, NowLines, useFeeAccount } from './FeeAccountParts';
import { PaperButtons } from './PaperButtons';

const REFERENCE_LABEL: Record<string, string> = {
  upi: 'UPI transaction number',
  cheque: 'Cheque number *',
  dd: 'Demand draft number *',
  card: 'Card slip number',
  online: 'Transaction number',
};

export function CollectFeeScreen({
  studentId,
  name,
  dueNow,
  mobile,
  amount,
  yearId,
  onBack,
}: {
  studentId: string;
  name: string;
  dueNow: number;
  mobile: string | null;
  amount?: number;
  yearId?: string;
  onBack: () => void;
}) {
  const account = useFeeAccount(studentId, yearId);
  const [saved, setSaved] = useState<{
    id: string;
    amount: number;
    waits: boolean;
    draft: boolean;
  } | null>(null);

  if (saved) {
    return (
      <PageScreen
        title={
          saved.waits
            ? saved.draft
              ? 'Demand draft saved'
              : 'Cheque saved'
            : 'Fee received'
        }
        sub={name}
        onBack={onBack}
      >
        <Card style={styles.card}>
          <AppText size={16} weight={700}>
            {saved.waits
              ? `${rupees(saved.amount)} saved for ${name}`
              : `${rupees(saved.amount)} received for ${name}`}
          </AppText>
          {saved.waits && (
            <Note
              text="It counts on the fees when you mark it cleared (open the student under Student fees)."
              tone="amber"
            />
          )}
          <AppText size={12.5} color={colors.muted}>
            Send the receipt to the family:
          </AppText>
          <PaperButtons
            paper={{
              kind: 'fee-receipt',
              id: saved.id,
              mobile,
              tellApp: true,
              message: receiptWords(name, saved.amount),
            }}
          />
        </Card>
        <AppButton title="Done" onPress={onBack} />
      </PageScreen>
    );
  }

  return (
    <PageScreen title="Collect fee" sub={name} onBack={onBack}>
      {account.isLoading ? (
        <Skeleton height={220} />
      ) : account.data ? (
        <PaymentForm
          studentId={studentId}
          account={account.data}
          dueNow={dueNow}
          asked={amount}
          onSaved={setSaved}
        />
      ) : (
        <ErrorCard
          error={account.error}
          onRetry={() => void account.refetch()}
        />
      )}
    </PageScreen>
  );
}

function PaymentForm({
  studentId,
  account,
  dueNow,
  asked,
  onSaved,
}: {
  studentId: string;
  account: FeeAccount;
  dueNow: number;
  /** What one fee of the list comes to (with what is owed before it); else all that is due now. */
  asked?: number;
  onSaved: (s: {
    id: string;
    amount: number;
    waits: boolean;
    draft: boolean;
  }) => void;
}) {
  const client = useQueryClient();
  const user = useSession(s => s.user);
  const anyDay = !!user && FULL_ACCESS_ROLES.includes(user.role);
  const today = account.today;
  const start = asked ?? (account.totals.dueNow || dueNow);
  const [amount, setAmount] = useState(start > 0 ? String(start) : '');
  const [day, setDay] = useState(today);
  const [mode, setMode] = useState('cash');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [once, setOnce] = useState(false);
  const [keepAdvance, setKeepAdvance] = useState(false);
  // The same payment sent again must not make a second receipt.
  const [key] = useState(newPaymentKey);
  const [problems, setProblems] = useState<Problems>({});
  const [refused, setRefused] = useState<string | null>(null);

  const paidOn = anyDay ? day : today;
  const plan = payPlan(account, amountOf(amount), once, paidOn);
  const waits = CLEARED_LATER.includes(mode);

  const save = useMutation({
    mutationFn: (paid: number) =>
      accountsApi.collect(studentId, {
        amount: paid,
        paidOn,
        mode,
        ...(mode !== 'cash' &&
          reference.trim() && { reference: reference.trim() }),
        ...(note.trim() && { note: note.trim() }),
        yearId: account.year.id,
        key,
        ...(plan.useOnce && { once: true }),
        ...(plan.over > 0 && { advance: true }),
      }),
    onSuccess: (r, paid) => {
      const kept = mode === 'dd' ? 'Demand draft saved.' : 'Cheque saved.';
      showToast(waits ? kept : 'Fee received.');
      onSaved({
        id: r.receiptId,
        amount: paid,
        waits,
        draft: mode === 'dd',
      });
      void client.invalidateQueries({ queryKey: ['page'] });
    },
    onError: e => {
      const said = refusalOf(e);
      const fields: Problems = {};
      for (const d of said.details) {
        const k = String(d.path) === 'paidOn' ? 'day' : String(d.path);
        fields[k] = String(d.message);
      }
      setProblems(fields);
      setRefused(Object.keys(fields).length ? null : said.message);
    },
  });

  const submit = () => {
    const found = checkMoney({ amount, day: paidOn, mode, reference }, today);
    if (!found.amount && plan.over > 0 && !keepAdvance) {
      found.amount = plan.tooMuch;
    }
    setProblems(found);
    setRefused(null);
    const paid = amountOf(amount);
    if (Object.keys(found).length === 0 && paid !== null) {
      save.mutate(paid);
    }
  };

  const { totals } = account;
  return (
    <>
      <Stats
        items={[
          {
            label: 'Total fee',
            value: rupees(totals.total),
            icon: 'file',
          },
          {
            label: 'Paid so far',
            value: rupees(totals.paid),
            icon: 'check',
            tone: 'green',
          },
          {
            label: 'Still to pay',
            value: rupees(totals.due),
            icon: 'clock',
            tone: 'amber',
          },
          {
            label: 'To pay now',
            value: rupees(totals.dueNow),
            icon: 'banknote',
            tone: 'red',
          },
        ]}
      />
      {nowLines(account).length > 0 && (
        <Card style={styles.card}>
          <NowLines account={account} />
        </Card>
      )}
      <FeeFacts account={account} />
      {plan.offer && (
        <ToggleRow
          label={`Whole yearly fee at once: ${
            plan.offer.percent
          }% off, pay ${rupees(plan.offer.pay)}`}
          value={once}
          onChange={on => {
            setOnce(on);
            setAmount(
              String(
                on && plan.offer ? plan.offer.pay : totals.dueNow || totals.due,
              ),
            );
          }}
        />
      )}
      <Card style={styles.card}>
        <AppTextInput
          label="Amount (₹) *"
          value={amount}
          keyboardType="decimal-pad"
          onChangeText={t => {
            setAmount(t);
            setProblems(p => ({ ...p, amount: undefined }));
          }}
          error={problems.amount}
        />
        {plan.over > 0 && (
          <ToggleRow
            label={`Keep ${rupees(plan.over)} as advance`}
            value={keepAdvance}
            onChange={setKeepAdvance}
          />
        )}
        {anyDay ? (
          <DateField
            label="Paid on *"
            value={day}
            onChange={setDay}
            error={problems.day}
          />
        ) : (
          <View style={styles.today}>
            <AppText size={12.5} weight={700}>
              Paid on
            </AppText>
            <AppText size={14}>{`Today, ${fullDay(today)}`}</AppText>
            {problems.day ? (
              <AppText size={12} weight={600} color={colors.danger}>
                {problems.day}
              </AppText>
            ) : null}
          </View>
        )}
        <ChoiceField
          label="Paid by *"
          value={mode}
          options={FEE_MODES}
          onChange={setMode}
          error={problems.mode}
        />
        {mode !== 'cash' && (
          <AppTextInput
            label={REFERENCE_LABEL[mode] ?? 'Transaction number'}
            value={reference}
            maxLength={60}
            onChangeText={setReference}
            error={problems.reference}
          />
        )}
        {waits && (
          <Note
            text={`Counted when you mark the ${
              mode === 'dd' ? 'demand draft' : 'cheque'
            } cleared. Until then the fees stay due.`}
            tone="amber"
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
        title="Save payment"
        icon="check"
        loading={save.isPending}
        onPress={submit}
      />
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  today: { gap: 5 },
});
