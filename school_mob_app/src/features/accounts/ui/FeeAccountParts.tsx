/**
 * A student's fee account on the phone (docs/fees.md, 2026-12-07): the fees asked now (late fines and bus months among them), what the school
 * should know (discount, advance, a cheque waiting, bus fee, a sibling, the staff's family), the receipts, a cheque marked cleared or bounced,
 * a late fine let go. One read of the account serves the opened fee row and the Collect fee screen.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/core/session/sessionStore';
import { colors } from '@/core/theme/theme';
import { canOnSchool } from '@/core/utils/permissions';
import { refusalOf } from '@/features/students/admit/api';
import { fullDay, rupees } from '@/features/pages/format';
import { AppButton } from '@/shared/ui/AppButton';
import { askFirst } from '@/shared/ui/askFirst';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { AskWindow, type AskSpec } from '@/shared/ui/AskWindow';
import { showToast } from '@/shared/ui/toast';
import { accountsApi } from '../api';
import type { AuthUser } from '@/core/session/types';
import { Card, Note, Stats } from '@/shared/ui/kit';
import { Skeleton } from '@/shared/ui/states';
import {
  amountOf,
  feeFacts,
  nextFee,
  nowLines,
  receiptLine,
  waitingIn,
  type FeeAccount,
  type FeeLine,
  type FeePayment,
} from '../model';
import { askCancelReceipt } from '../feeAsks';
import { PaperButtons } from './PaperButtons';

/**
 * Who sees a student's fees (2026-12-07, owner): whoever may look at the fees (the school admin, the principal, the accountant, reception, the
 * vice principal, the director); never a teacher. The server checks it again.
 */
export const seesFees = (user: AuthUser | null) =>
  !!user && canOnSchool(user, 'fees.view', 'fees.collect', 'fees.manage');

/** Under 'page', so every save that refreshes the pages refreshes it too. */
export const feeAccountKey = (studentId: string, yearId?: string) => [
  'page',
  'fee-account',
  studentId,
  ...(yearId ? [yearId] : []),
];

/** Of the running year, or of an earlier one (a family may still pay it). */
export const useFeeAccount = (studentId: string, yearId?: string) =>
  useQuery({
    queryKey: feeAccountKey(studentId, yearId),
    queryFn: () => accountsApi.account(studentId, yearId),
  });

/** The fees asked now, one line each: what is left of it, and when it was due. */
export function NowLines({ account }: { account: FeeAccount }) {
  const lines = nowLines(account);
  if (lines.length === 0) {
    return null;
  }
  return (
    <View style={styles.list} accessibilityLabel="What is to be paid now">
      {lines.map(l => (
        <View key={l.id} style={styles.line}>
          <View style={styles.flex}>
            <AppText size={13} weight={600}>
              {l.name}
            </AppText>
            <AppText
              size={11.5}
              color={l.status === 'late' ? colors.danger : colors.muted}
            >
              {`Due on ${fullDay(l.dueDate)}${
                l.paid > 0
                  ? ` (${rupees(l.paid)} paid of ${rupees(l.net)})`
                  : ''
              }${l.status === 'late' ? ', late' : ''}`}
            </AppText>
          </View>
          <AppText size={13} weight={700}>
            {rupees(l.due)}
          </AppText>
        </View>
      ))}
    </View>
  );
}

/** The year's fees in four figures: the total, what is paid, what is left (and due now), and the next fee with its day. */
export function FeeFigures({ account }: { account: FeeAccount }) {
  const t = account.totals;
  const next = nextFee(account.lines);
  return (
    <Stats
      items={[
        {
          label: 'Total fee',
          value: rupees(t.total),
          note: t.discount > 0 ? `${rupees(t.discount)} discount` : undefined,
          icon: 'file',
          tone: 'blue',
        },
        {
          label: 'Paid',
          value: rupees(t.paid),
          note:
            t.pending > 0
              ? `${rupees(t.pending)} by ${waitingIn(
                  account.payments,
                )}, not cleared`
              : undefined,
          icon: 'check',
          tone: 'green',
        },
        {
          label: 'Still to pay',
          value: rupees(t.due),
          note:
            t.dueNow > 0
              ? `${rupees(t.dueNow)} to pay now${
                  t.late > 0 ? `, ${rupees(t.late)} late` : ''
                }`
              : undefined,
          icon: 'clock',
          tone: 'amber',
        },
        {
          label: 'Next fee',
          value: next
            ? rupees(next.amount)
            : t.due > 0
            ? 'Due now'
            : 'All paid',
          note: next
            ? `Due on ${fullDay(next.dueDate)}`
            : t.due > 0
            ? 'Nothing more later this year'
            : undefined,
          icon: 'cal',
          tone: 'violet',
        },
      ]}
    />
  );
}

/**
 * On the student's page, at the end (2026-12-07, owner: "mobile app mein bhi student page par fees dikhao"): this year's fees, and Open fees
 * to the student's fee screen. Asked only for whoever may see the fees.
 */
export function StudentFeesCard({
  studentId,
  onOpen,
}: {
  studentId: string;
  onOpen: () => void;
}) {
  const user = useSession(s => s.user);
  const sees = seesFees(user);
  const account = useQuery({
    queryKey: feeAccountKey(studentId),
    queryFn: () => accountsApi.account(studentId),
    enabled: sees,
  });
  if (!sees) {
    return null;
  }
  const a = account.data;
  return (
    <Card style={styles.card}>
      <View style={styles.line}>
        <AppText size={15} weight={800} style={styles.flex}>
          {a ? `Fees ${a.year.name}` : 'Fees'}
        </AppText>
      </View>
      {a ? (
        <FeeFigures account={a} />
      ) : account.error ? (
        <AppText size={12.5} color={colors.muted}>
          {refusalOf(account.error).message}
        </AppText>
      ) : (
        <Skeleton height={120} />
      )}
      <AppButton title="Open fees" icon="rupee" ghost onPress={onOpen} />
    </Card>
  );
}

export function FeeFacts({ account }: { account: FeeAccount }) {
  const facts = feeFacts(account);
  return (
    <>
      {facts.map(f => (
        <Note key={f} text={f} tone="sky" icon="rupee" />
      ))}
    </>
  );
}

/** A reason asked in place (and, for a bounced cheque, the charge): nothing is sent until Save. */
function AskReason({
  title,
  label,
  missing,
  charge,
  busy,
  onSend,
  onCancel,
}: {
  title: string;
  label: string;
  missing: string;
  charge?: boolean;
  busy: boolean;
  onSend: (reason: string, charge: number | null) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  const [fee, setFee] = useState('');
  const [problems, setProblems] = useState<{
    reason?: string;
    charge?: string;
  }>({});
  const send = () => {
    const found: { reason?: string; charge?: string } = {};
    if (reason.trim().length < 3) {
      found.reason = missing;
    }
    const n = fee.trim() === '' ? null : Number(fee.trim());
    if (
      n !== null &&
      (!Number.isFinite(n) || n < 0 || (n > 0 && amountOf(fee) === null))
    ) {
      found.charge = 'Enter 0 or more, with at most 2 decimals';
    }
    setProblems(found);
    if (!found.reason && !found.charge) {
      onSend(reason.trim(), n && n > 0 ? n : null);
    }
  };
  return (
    <View style={styles.ask}>
      <AppText size={13} weight={700}>
        {title}
      </AppText>
      <AppTextInput
        label={label}
        value={reason}
        maxLength={200}
        onChangeText={setReason}
        error={problems.reason}
      />
      {charge && (
        <AppTextInput
          label="Bounce charge (₹)"
          value={fee}
          keyboardType="decimal-pad"
          onChangeText={setFee}
          error={problems.charge}
        />
      )}
      <View style={styles.pair}>
        <View style={styles.flex}>
          <AppButton title="Cancel" ghost disabled={busy} onPress={onCancel} />
        </View>
        <View style={styles.flex}>
          <AppButton title="Save" icon="check" loading={busy} onPress={send} />
        </View>
      </View>
    </View>
  );
}

type Asking =
  | { kind: 'bounce'; payment: FeePayment }
  | { kind: 'waive'; line: FeeLine }
  | null;

/** The opened fee row of a student: facts, late fines (let go), and the receipts (sent again; a cheque cleared or bounced). */
export function FeeAccountBlock({
  studentId,
  mobile,
  yearId,
}: {
  studentId: string;
  mobile: string | null;
  yearId?: string;
}) {
  const client = useQueryClient();
  const user = useSession(s => s.user);
  const manage = !!user && canOnSchool(user, 'fees.manage');
  // Who may only look sends and downloads nothing (the server refuses it), as on the website.
  const sends = manage || (!!user && canOnSchool(user, 'fees.collect'));
  const account = useFeeAccount(studentId, yearId);
  const [cancelling, setCancelling] = useState<AskSpec | null>(null);
  const [asking, setAsking] = useState<Asking>(null);
  const [refused, setRefused] = useState<string | null>(null);

  const done = (said: string) => {
    showToast(said);
    setAsking(null);
    setRefused(null);
    void client.invalidateQueries({ queryKey: ['page'] });
  };
  const failed = (e: unknown) => setRefused(refusalOf(e).message);
  const clear = useMutation({
    mutationFn: (p: FeePayment) => accountsApi.clear(studentId, p.id),
    onSuccess: (_, p) =>
      done(p.mode === 'dd' ? 'Demand draft cleared' : 'Cheque cleared'),
    onError: failed,
  });
  const bounce = useMutation({
    mutationFn: (v: {
      payment: FeePayment;
      reason: string;
      charge: number | null;
    }) =>
      accountsApi.bounce(studentId, v.payment.id, {
        reason: v.reason,
        charge: v.charge,
      }),
    onSuccess: () => done('Marked as bounced'),
    onError: failed,
  });
  const waive = useMutation({
    mutationFn: (v: { line: FeeLine; reason: string }) =>
      accountsApi.waiveFine(studentId, v.line.id, v.reason),
    onSuccess: () => done('Late fine let go'),
    onError: failed,
  });

  const a = account.data;
  if (!a) {
    return null;
  }
  const fines = manage
    ? a.lines.filter(l => l.kind === 'fine' && l.due > 0)
    : [];
  const receipts = a.payments.filter(
    p => p.status === 'valid' || p.status === 'pending',
  );
  return (
    <View style={styles.block}>
      <FeeFacts account={a} />
      {fines.map(l =>
        asking?.kind === 'waive' && asking.line.id === l.id ? (
          <AskReason
            key={l.id}
            title={`Let go ${l.name}?`}
            label="Reason"
            missing="Say why the fine is let go"
            busy={waive.isPending}
            onSend={reason => waive.mutate({ line: l, reason })}
            onCancel={() => setAsking(null)}
          />
        ) : (
          <View key={l.id} style={styles.line}>
            <AppText size={12.5} weight={600} style={styles.flex}>
              {`${l.name}: ${rupees(l.due)}`}
            </AppText>
            <AppButton
              title="Let go"
              ghost
              accessibilityLabel={`Let go: ${l.name}`}
              onPress={() => setAsking({ kind: 'waive', line: l })}
            />
          </View>
        ),
      )}
      {receipts.map(p => (
        <View key={p.id} style={styles.receipt}>
          <AppText size={12.5} weight={700}>
            {receiptLine(p)}
          </AppText>
          {p.status === 'pending' ? (
            manage ? (
              asking?.kind === 'bounce' && asking.payment.id === p.id ? (
                <AskReason
                  title={`${p.mode === 'dd' ? 'Demand draft' : 'Cheque'} ${
                    p.reference ?? ''
                  } bounced?`}
                  label="Reason"
                  missing="Say why it came back"
                  charge
                  busy={bounce.isPending}
                  onSend={(reason, charge) =>
                    bounce.mutate({ payment: p, reason, charge })
                  }
                  onCancel={() => setAsking(null)}
                />
              ) : (
                <View style={styles.pair}>
                  <View style={styles.flex}>
                    <AppButton
                      title="Cleared"
                      icon="check"
                      accessibilityLabel={`Cleared: receipt ${p.number}`}
                      loading={clear.isPending && clear.variables?.id === p.id}
                      onPress={() =>
                        askFirst(
                          `${p.mode === 'dd' ? 'Demand draft' : 'Cheque'} ${
                            p.reference ?? ''
                          } of ${rupees(p.amount)} will be marked cleared.`,
                          'Yes, cleared',
                          () => clear.mutate(p),
                        )
                      }
                    />
                  </View>
                  <View style={styles.flex}>
                    <AppButton
                      title="Bounced"
                      ghost
                      accessibilityLabel={`Bounced: receipt ${p.number}`}
                      onPress={() => setAsking({ kind: 'bounce', payment: p })}
                    />
                  </View>
                </View>
              )
            ) : null
          ) : sends ? (
            <PaperButtons
              paper={{
                kind: 'fee-receipt',
                id: p.id,
                number: p.number,
                mobile,
                tellApp: true,
              }}
            >
              {manage && p.source !== 'carried' ? (
                <AppButton
                  title="Cancel"
                  icon="close"
                  ghost
                  accessibilityLabel={`Cancel receipt ${p.number}`}
                  onPress={() => setCancelling(askCancelReceipt(a, p))}
                />
              ) : null}
            </PaperButtons>
          ) : null}
        </View>
      ))}
      {refused && <Note text={refused} tone="red" />}
      {cancelling && (
        <AskWindow spec={cancelling} onClose={() => setCancelling(null)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { gap: 10 },
  list: { gap: 8 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  receipt: { gap: 6 },
  pair: { flexDirection: 'row', gap: 10 },
  ask: {
    gap: 10,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  card: { gap: 12 },
});
