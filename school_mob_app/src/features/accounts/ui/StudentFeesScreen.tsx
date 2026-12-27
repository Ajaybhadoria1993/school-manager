/**
 * One student's fees on the phone, everything the website's page does (2026-12-12, owner: "jo web se kar sakte hain wo mobile se bhi kare"):
 * the year's figures (an earlier year too), every fee with its day and its own Collect, what the school should know, the receipts (a cheque
 * cleared or bounced, a receipt cancelled, a late fine let go), money given back, the fee bill, and Change fees (discount, how it is paid,
 * their own fees, optional and bus fees, new or old student; for one who left the final fee). Whoever may only look (fees.view) only looks;
 * changing needs fees.manage, and the server checks it again.
 */
import { FeatureGate } from '@/shared/ui/FeatureGate';
import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useSession } from '@/core/session/sessionStore';
import { colors, tones } from '@/core/theme/theme';
import { canOnSchool } from '@/core/utils/permissions';
import { dot, fullDay, rupees, sentence } from '@/features/pages/format';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AskWindow, type AskSpec } from '@/shared/ui/AskWindow';
import { ClassChips } from '@/shared/ui/filters';
import { Card, ListRow, Note, Pill, SectionTitle } from '@/shared/ui/kit';
import { HeaderButton, PageScreen } from '@/shared/ui/Screen';
import { SheetWindow } from '@/shared/ui/SheetWindow';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { whatsappLink } from '../api';
import {
  askBus,
  askCancelRefund,
  askDiscount,
  askOptional,
  askOwnFees,
  askRefund,
  askSettle,
  askStudentPlan,
  askType,
} from '../feeAsks';
import { isAnytime } from '../feeRules';
import { parentMobile, type FeeAccount, type FeeLine } from '../model';
import { FeeAccountBlock, FeeFigures, useFeeAccount } from './FeeAccountParts';
import { PaperButtons } from './PaperButtons';

const STATUS: Record<
  FeeLine['status'],
  { word: string; tone: keyof typeof tones }
> = {
  paid: { word: 'Paid', tone: 'green' },
  upcoming: { word: 'Upcoming', tone: 'grey' },
  due: { word: 'Due', tone: 'amber' },
  late: { word: 'Late', tone: 'red' },
  // Not paid in its session, asked in the next one (2026-12-27, owner).
  moved: { word: 'Moved to next year', tone: 'sky' },
};

/** Whether there is a fee to change; a late fine, the bus fee and an earlier year's due are not written in Change fees. */
const hasFees = (a: FeeAccount) =>
  a.lines.some(l => l.kind !== 'fine' && l.kind !== 'bus' && l.kind !== 'previous');

/** The changes this account can take now, in the order the website offers them. */
export function feeChanges(
  a: FeeAccount,
  anyDay: boolean,
): { label: string; ask: () => AskSpec }[] {
  const running = (a.year.status ?? 'active') === 'active';
  const left = a.student.status === 'inactive';
  const out: { label: string; ask: () => AskSpec }[] = [];
  if (running) {
    if (a.lines.length > 0) {
      const ward = a.staffWard;
      out.push({
        label: a.discount ? 'Change discount' : 'Discount',
        ask: () =>
          askDiscount(
            a,
            ward
              ? ward.relation === 'child'
                ? 'Staff child'
                : 'Staff relative'
              : a.siblings?.length
              ? 'Sibling'
              : '',
          ),
      });
    }
    if (a.lines.some(l => l.kind === 'yearly' && l.due > 0)) {
      out.push({ label: 'How it is paid', ask: () => askStudentPlan(a) });
    }
    out.push({ label: hasFees(a) ? 'Change fees' : 'Add fees', ask: () => askOwnFees(a) });
    if ((a.optional ?? []).length > 0 && !a.custom) {
      out.push({ label: 'Optional fees', ask: () => askOptional(a) });
    }
    out.push({
      label: a.bus ? 'Bus fee: on' : 'Bus fee',
      ask: () => askBus(a),
    });
    out.push({
      label: a.type === 'new' ? 'Make old student' : 'Make new student',
      ask: () => askType(a),
    });
  }
  if (left || a.settlement) {
    out.push({
      label: a.settlement ? 'Change final fees' : 'Set final fees',
      ask: () => askSettle(a),
    });
    if ((a.totals.received ?? 0) > (a.totals.refunded ?? 0)) {
      out.push({ label: 'Give money back', ask: () => askRefund(a, anyDay) });
    }
  }
  return out;
}

/** Every fee of the year. A fee still owed is collected from here: what pays it and everything owed before it. */
function Fees({
  account,
  onCollect,
}: {
  account: FeeAccount;
  onCollect?: (amount: number) => void;
}) {
  let owed = 0;
  return (
    <Card style={styles.fees}>
      {(account.moves ?? []).map(m => (
        <AppText key={m.at} size={12.5} weight={700} color={tones.sky[0]}>
          {`Not paid in ${account.year.name}, moved to ${m.to}: ${rupees(m.amount)}`}
        </AppText>
      ))}
      {account.lines.map(l => {
        owed += l.due > 0 ? Math.round(l.due * 100) : 0;
        const upTo = owed / 100;
        const look = STATUS[l.status];
        return (
          <View key={l.id} style={styles.fee}>
            <View style={styles.flex}>
              <AppText size={13.5} weight={600}>
                {l.name}
              </AppText>
              <AppText size={11.5} color={colors.muted}>
                {dot(
                  isAnytime(l, account.year)
                    ? `Any time till ${fullDay(l.dueDate)}`
                    : fullDay(l.dueDate),
                  l.addedBy ? `Added by ${l.addedBy}` : null,
                  l.paid > 0 && l.due > 0
                    ? `${rupees(l.paid)} paid of ${rupees(l.net)}`
                    : null,
                  (l.fromAdvance ?? 0) > 0
                    ? `${rupees(l.fromAdvance ?? 0)} from advance`
                    : null,
                )}
              </AppText>
            </View>
            <View style={styles.right}>
              <AppText size={13.5} weight={700}>
                {rupees(l.due > 0 ? l.due : l.net)}
              </AppText>
              {l.due > 0 && onCollect ? (
                <Pressable
                  onPress={() => onCollect(upTo)}
                  accessibilityRole="button"
                  accessibilityLabel={`Collect fee for ${l.name}`}
                  hitSlop={8}
                >
                  <AppText
                    size={12.5}
                    weight={700}
                    color={l.status === 'late' ? colors.danger : colors.link}
                  >
                    {l.status === 'late' ? 'Late · Collect' : 'Collect'}
                  </AppText>
                </Pressable>
              ) : (
                <AppText size={12} weight={700} color={tones[look.tone][0]}>
                  {look.word}
                </AppText>
              )}
            </View>
          </View>
        );
      })}
    </Card>
  );
}

export function StudentFeesScreen({
  studentId,
  name,
  onBack,
  onCollect,
}: {
  studentId: string;
  name: string;
  onBack: () => void;
  onCollect: (p: {
    studentId: string;
    name: string;
    dueNow: number;
    mobile: string | null;
    amount?: number;
    yearId?: string;
  }) => void;
}) {
  const user = useSession(s => s.user);
  const collects = !!user && canOnSchool(user, 'fees.collect');
  const manages = !!user && canOnSchool(user, 'fees.manage');
  const anyDay = !!user && canOnSchool(user, 'fees.backdate');
  const [yearId, setYearId] = useState<string | undefined>();
  const [changing, setChanging] = useState(false);
  const [bill, setBill] = useState(false);
  const [total, setTotal] = useState(false);
  const [asking, setAsking] = useState<AskSpec | null>(null);
  const account = useFeeAccount(studentId, yearId);
  const a = account.data;
  const mobile = a ? parentMobile(a) : null;
  const changes = a && manages ? feeChanges(a, anyDay) : [];
  const collect = (amount?: number) =>
    a &&
    onCollect({
      studentId,
      name,
      dueNow: a.totals.dueNow,
      mobile,
      ...(amount !== undefined && { amount }),
      ...(yearId && { yearId }),
    });
  const years = a?.years ?? [];
  const parent = a?.student.guardians[0];

  return (
    <PageScreen
      title={a ? `Fees ${a.year.name}` : 'Fees'}
      sub={name}
      onBack={onBack}
      action={
        changes.length > 0 ? (
          <HeaderButton
            label={a && !hasFees(a) ? 'Add fees' : 'Change'}
            icon={a && !hasFees(a) ? 'plus' : 'pencil'}
            onPress={() => setChanging(true)}
          />
        ) : undefined
      }
      refreshing={account.isRefetching}
      onRefresh={() => void account.refetch()}
    >
      {account.isPending ? (
        <Skeleton height={220} />
      ) : !a ? (
        <ErrorCard
          error={account.error}
          onRetry={() => void account.refetch()}
        />
      ) : (
        <>
          <FeeFigures account={a} />
          {years.length > 1 && (
            <ClassChips
              classes={years.map(y => ({
                id: y.id,
                name: y.due > 0 ? `${y.name}: ${rupees(y.due)} due` : y.name,
              }))}
              value={a.year.id}
              allLabel={null}
              onChange={id => setYearId(id ?? undefined)}
            />
          )}
          {a.settlement ? (
            <Note
              text={`Final fees ${rupees(a.settlement.total)}, set by ${
                a.settlement.by
              }: ${a.settlement.note}`}
              tone="amber"
              icon="rupee"
            />
          ) : a.student.status === 'inactive' ? (
            <Note
              text="This student has left. Set what the school takes: Change > Set final fees."
              tone="amber"
              icon="rupee"
            />
          ) : null}
          {/* The top Collect fee is gone (2026-12-23, owner): each fee has its own Collect; money in advance stays here. */}
          {collects && a.totals.due === 0 && (
            <AppButton
              title="Take advance"
              icon="rupee"
              onPress={() => collect()}
            />
          )}
          {(collects || manages) && (
            <View style={styles.pair}>
              <View style={styles.flex}>
                <AppButton
                  title="Fee bill"
                  icon="file"
                  ghost
                  onPress={() => setBill(true)}
                />
              </View>
              {a.payments.some(p => p.status === 'valid') && (
                <View style={styles.flex}>
                  <AppButton
                    title="Total receipt"
                    icon="file"
                    ghost
                    onPress={() => setTotal(true)}
                  />
                </View>
              )}
              {a.totals.dueNow > 0 && mobile && (
                <View style={styles.flex}>
                  <FeatureGate features={['whatsapp']}>
                  <AppButton
                    title="Remind"
                    icon="send"
                    ghost
                    accessibilityLabel="Remind the parent on WhatsApp"
                    onPress={() =>
                      void Linking.openURL(
                        whatsappLink(
                          mobile,
                          `Dear ${
                            parent?.name ?? 'Parent'
                          }, school fee of ${rupees(
                            a.totals.dueNow,
                          )} is pending for ${a.student.name}${
                            a.student.classLabel
                              ? ` (${a.student.classLabel})`
                              : ''
                          }. Please pay it at the school.`,
                        ),
                      )
                    }
                  />
                  </FeatureGate>
                </View>
              )}
            </View>
          )}
          <SectionTitle title="Fees" />
          {a.lines.length === 0 ? (
            <Note
              text="No fees yet. Set the class fees in Fee structure."
              tone="grey"
              icon="rupee"
            />
          ) : (
            <Fees account={a} onCollect={collects ? collect : undefined} />
          )}
          {a.custom && !a.settlement && (
            <AppText size={12} color={colors.muted}>
              This student has their own fees. A change of the class fees does
              not touch them.
            </AppText>
          )}
          <SectionTitle title="Receipts" />
          {a.payments.length === 0 && (
            <Note text="Nothing paid yet" tone="grey" icon="file" />
          )}
          <FeeAccountBlock
            studentId={studentId}
            name={name}
            mobile={mobile}
            yearId={yearId}
          />
          {a.payments
            .filter(p => p.status === 'cancelled' || p.status === 'bounced')
            .map(p => (
              <View key={p.id} style={styles.refund}>
                <ListRow
                  title={`${p.number} · ${rupees(p.amount)}`}
                  sub={dot(fullDay(p.paidOn), p.cancelled?.reason)}
                  right={<Pill text={sentence(p.status)} tone="red" />}
                />
                {/* The paper stays, stamped CANCELLED: it may be asked for. */}
                {(collects || manages) && (
                  <PaperButtons
                    paper={{
                      kind: 'fee-receipt',
                      id: p.id,
                      number: p.number,
                    }}
                  />
                )}
              </View>
            ))}
          {(a.refunds ?? []).length > 0 && (
            <>
              <SectionTitle title="Money given back" />
              {a.refunds!.map(r => (
                <View key={r.id} style={styles.refund}>
                  <ListRow
                    title={`${rupees(r.amount)} · ${r.note}`}
                    sub={dot(
                      fullDay(r.paidOn),
                      sentence(r.mode),
                      r.cancelled ? `Cancelled: ${r.cancelled.reason}` : null,
                    )}
                    right={
                      r.cancelled ? (
                        <Pill text="Cancelled" tone="red" />
                      ) : undefined
                    }
                  />
                  {/* An advance moved into a later year left nobody's hands: no voucher. */}
                  {(collects || manages) && !r.moved && (
                    <PaperButtons
                      paper={{
                        kind: 'refund-voucher',
                        id: r.id,
                        number: r.number,
                        mobile,
                        message: `Money given back for ${name}, voucher ${
                          r.number
                        }: ${rupees(r.amount)}`,
                      }}
                    >
                      {manages && !r.cancelled ? (
                        <AppButton
                          title="Cancel return"
                          icon="close"
                          ghost
                          accessibilityLabel={`Cancel the return of ${rupees(
                            r.amount,
                          )}`}
                          onPress={() => setAsking(askCancelRefund(a, r))}
                        />
                      ) : null}
                    </PaperButtons>
                  )}
                </View>
              ))}
            </>
          )}
          {changing && (
            <SheetWindow
              title={hasFees(a) ? 'Change fees' : 'Add fees'}
              sub={a.student.name}
              onClose={() => setChanging(false)}
            >
              {changes.map(c => (
                <AppButton
                  key={c.label}
                  title={c.label}
                  ghost
                  onPress={() => {
                    setChanging(false);
                    setAsking(c.ask());
                  }}
                />
              ))}
            </SheetWindow>
          )}
          {bill && (
            <SheetWindow
              title="Fee bill"
              sub={a.student.name}
              onClose={() => setBill(false)}
            >
              <PaperButtons
                paper={{
                  kind: 'fee-bill',
                  id: studentId,
                  sub: a.year.id,
                  mobile,
                  message: `Fee bill of ${a.student.name}, ${
                    a.year.name
                  }: ${rupees(a.totals.dueNow)} to pay now`,
                }}
              />
            </SheetWindow>
          )}
          {total && (
            <SheetWindow
              title="Total receipt"
              sub={a.student.name}
              onClose={() => setTotal(false)}
            >
              <PaperButtons
                paper={{
                  kind: 'fee-total',
                  id: studentId,
                  sub: a.year.id,
                  mobile,
                  message: `Total receipt of ${a.student.name}, ${
                    a.year.name
                  }: ${rupees(a.totals.paid)} paid, ${rupees(
                    a.totals.due,
                  )} to pay`,
                }}
              />
            </SheetWindow>
          )}
          {asking && (
            <AskWindow
              key={asking.title}
              spec={asking}
              onClose={() => setAsking(null)}
            />
          )}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pair: { flexDirection: 'row', gap: 10 },
  fees: { paddingVertical: 4 },
  fee: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  right: { alignItems: 'flex-end', gap: 3 },
  refund: { gap: 6 },
});
