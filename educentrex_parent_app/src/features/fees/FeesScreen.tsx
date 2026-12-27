/** The year's fees: what is paid, what is to pay, and each receipt. */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { errorCode } from '@/core/network/apiClient';
import { colors, type Tone } from '@/core/theme/theme';
import { longDay } from '@/core/utils/dates';
import { rupees } from '@/core/utils/money';
import { AppText } from '@/shared/ui/AppText';
import { CardAction } from '@/shared/ui/CardAction';
import { ListRow, Pill, SectionTitle, Stats } from '@/shared/ui/kit';
import { Segments } from '@/shared/ui/Segments';
import { SheetWindow } from '@/shared/ui/SheetWindow';
import { EmptyCard } from '@/shared/ui/states';
import { useFees } from '../child/api';
import { ChildPage, Loaded } from '../child/ChildPage';
import type { ChildSummary, FeeAccount, FeeLineStatus } from '../child/types';

const LINE: Record<FeeLineStatus, { label: string; tone: Tone }> = {
  paid: { label: 'Paid', tone: 'green' },
  upcoming: { label: 'Coming', tone: 'grey' },
  due: { label: 'Due', tone: 'amber' },
  late: { label: 'Late', tone: 'red' },
  moved: { label: 'Moved to next year', tone: 'grey' },
};

type Payment = FeeAccount['payments'][number];

/** "bank_transfer" as "Bank transfer". */
const words = (code: string) =>
  code.charAt(0).toUpperCase() + code.slice(1).replace(/_/g, ' ');

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.line}>
      <AppText size={13} color={colors.muted}>
        {label}
      </AppText>
      <AppText size={13} weight={700} style={styles.value}>
        {value}
      </AppText>
    </View>
  );
}

function Receipt({
  payment,
  onClose,
}: {
  payment: Payment;
  onClose: () => void;
}) {
  return (
    <SheetWindow
      title={`Receipt ${payment.number}`}
      sub={longDay(payment.paidOn)}
      onClose={onClose}
    >
      {payment.lines.map((l, i) => (
        <Line
          key={i}
          label={l.name}
          value={
            l.left === undefined
              ? rupees(l.amount)
              : `${rupees(l.amount)} · ${
                  l.left > 0 ? `${rupees(l.left)} left` : 'paid in full'
                }`
          }
        />
      ))}
      <View style={styles.rule} />
      <Line label="Total paid" value={rupees(payment.amount)} />
      <Line label="Paid by" value={words(payment.mode)} />
      {payment.reference ? (
        <Line label="Reference" value={payment.reference} />
      ) : null}
      <Line label="Received by" value={payment.receivedBy} />
      {payment.status !== 'valid' ? (
        <Line label="Receipt" value={words(payment.status)} />
      ) : null}
      {payment.after && payment.status === 'valid' ? (
        <>
          <View style={styles.rule} />
          <AppText size={13} weight={800}>
            After this payment
          </AppText>
          <Line label="Paid so far" value={rupees(payment.after.paid)} />
          <Line label="Still to pay" value={rupees(payment.after.due)} />
          {payment.after.advance > 0 ? (
            <Line label="Advance" value={rupees(payment.after.advance)} />
          ) : null}
          {payment.after.now > 0 ? (
            <Line label="To pay now" value={rupees(payment.after.now)} />
          ) : null}
          {payment.after.next ? (
            <Line
              label="Next payment"
              value={`${rupees(payment.after.next.amount)} on ${longDay(
                payment.after.next.date,
              )}`}
            />
          ) : null}
        </>
      ) : null}
    </SheetWindow>
  );
}

/** Every fee of the year with what is paid and left, and what each receipt paid: one paper for the whole year. */
function TotalReceipt({
  account,
  onClose,
}: {
  account: FeeAccount;
  onClose: () => void;
}) {
  const valid = account.payments.filter(p => p.status === 'valid');
  return (
    <SheetWindow
      title="Total receipt"
      sub={account.year.name}
      onClose={onClose}
    >
      {account.lines.map(l => (
        <Line
          key={l.id}
          label={l.name}
          value={`${rupees(l.paid)} of ${rupees(l.net)}${
            l.due > 0 ? ` · ${rupees(l.due)} left` : ''
          }`}
        />
      ))}
      <View style={styles.rule} />
      <Line label="Paid so far" value={rupees(account.totals.paid)} />
      <Line label="Still to pay" value={rupees(account.totals.due)} />
      {valid.length > 0 ? (
        <>
          <View style={styles.rule} />
          <AppText size={13} weight={800}>
            Receipts
          </AppText>
          {valid.map(p => (
            <Line
              key={p.id}
              label={`${p.number} · ${longDay(p.paidOn)}`}
              value={rupees(p.amount)}
            />
          ))}
        </>
      ) : null}
    </SheetWindow>
  );
}

function Account({
  account,
  onYear,
}: {
  account: FeeAccount;
  onYear: (id: string) => void;
}) {
  const [open, setOpen] = useState<Payment | null>(null);
  const [total, setTotal] = useState(false);
  return (
    <>
      {account.years.length > 1 && (
        <Segments
          items={account.years.map(y => ({ key: y.id, label: y.name }))}
          active={account.year.id}
          onSelect={onYear}
        />
      )}
      {account.lines.length + account.payments.length > 0 && (
        <Stats
          items={[
            { label: 'Total fee', value: rupees(account.totals.total) },
            {
              label: 'Paid',
              value: rupees(account.totals.paid),
              tone: 'green',
            },
            // Nothing to pay now: no line saying 0.
            ...(account.totals.dueNow > 0
              ? [
                  {
                    label: 'To pay now',
                    value: rupees(account.totals.dueNow),
                    tone: 'red' as const,
                  },
                ]
              : []),
          ]}
        />
      )}
      {account.lines.length === 0 ? (
        <EmptyCard icon="rupee" text="No fees yet." />
      ) : (
        account.lines.map(l => (
          <ListRow
            key={l.id}
            title={l.name}
            sub={
              // Any time in the session: one yearly fee due on its last day, never late before then.
              l.kind === 'yearly' && l.dueDate === account.year.endDate
                ? `Pay any time till ${longDay(l.dueDate)}`
                : `Due ${longDay(l.dueDate)}`
            }
            right={
              <View style={styles.right}>
                <AppText size={14} weight={800}>
                  {rupees(l.status === 'paid' ? l.paid : l.status === 'moved' ? l.moved ?? 0 : l.due)}
                </AppText>
                <Pill text={LINE[l.status].label} tone={LINE[l.status].tone} />
              </View>
            }
          />
        ))
      )}
      {account.payments.some(p => p.status === 'valid') && (
        <CardAction
          title="Total receipt"
          label="Total receipt"
          onPress={() => setTotal(true)}
        />
      )}
      {account.payments.length > 0 && <SectionTitle title="Receipts" />}
      {account.payments.map(p => (
        <ListRow
          key={p.id}
          title={`${rupees(p.amount)} · ${p.number}`}
          sub={[
            longDay(p.paidOn),
            p.status !== 'valid' ? words(p.status) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
          right={
            <CardAction
              title="Receipt"
              label={`Receipt ${p.number}`}
              onPress={() => setOpen(p)}
            />
          }
        />
      ))}
      {open && <Receipt payment={open} onClose={() => setOpen(null)} />}
      {total && <TotalReceipt account={account} onClose={() => setTotal(false)} />}
    </>
  );
}

function Body({ child }: { child: ChildSummary }) {
  const [year, setYear] = useState<string | undefined>(undefined);
  const query = useFees(child.id, year);
  // No fee structure for the class yet is not a failure.
  if (query.isError && errorCode(query.error)?.endsWith('NOT_FOUND')) {
    return <EmptyCard icon="rupee" text="No fees yet." />;
  }
  return (
    <Loaded query={query}>
      {account => <Account account={account} onYear={setYear} />}
    </Loaded>
  );
}

export function FeesScreen() {
  return <ChildPage title="Fees">{child => <Body child={child} />}</ChildPage>;
}

const styles = StyleSheet.create({
  right: { alignItems: 'flex-end', gap: 4 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  value: { flexShrink: 1, textAlign: 'right' },
  rule: { height: 1, backgroundColor: colors.border },
});
