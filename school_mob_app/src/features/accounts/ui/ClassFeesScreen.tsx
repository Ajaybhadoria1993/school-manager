/**
 * One class's fees on the phone, as the website's Fee structure shows a chosen class (2026-12-12): New student and Old student, each section with
 * its fees, how the yearly fee is paid and the discount for paying at once. Whoever may change fees (fees.manage) adds, changes and removes
 * them here; everyone else only looks. The server checks it again.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '@/core/session/sessionStore';
import { colors } from '@/core/theme/theme';
import { canOnSchool } from '@/core/utils/permissions';
import { dot, fullDay, rupees } from '@/features/pages/format';
import { read } from '@/features/pages/http';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AskWindow, type AskSpec } from '@/shared/ui/AskWindow';
import { Segments } from '@/shared/ui/filters';
import { Card, Note, SectionTitle } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { TopOn } from '@/shared/ui/scrollTop';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import {
  amountFor,
  askClassPlan,
  askCopyFees,
  askFee,
  askFullPay,
  askRemoveFee,
  instalmentWords,
  type ClassFees,
  type FeeItem,
  type FeeSection,
  type FeeStructure,
  type StudentType,
} from '../feeAsks';
import { PLAN_TYPES } from '../feeRules';
import { RteBplFees } from './RteBplFees';

export const feeStructureKey = ['page', 'fee-structure'] as const;

const WHO: { key: StudentType; label: string }[] = [
  { key: 'new', label: 'New student' },
  { key: 'old', label: 'Old student' },
];

function Fee({
  item,
  who,
  onChange,
  onRemove,
}: {
  item: FeeItem;
  who: StudentType;
  onChange?: () => void;
  onRemove?: () => void;
}) {
  return (
    <View style={styles.fee}>
      <View style={styles.flex}>
        <AppText size={13.5} weight={600}>
          {item.name}
        </AppText>
        {(item.dueDate || item.optional || item.refundable) && (
          <AppText size={11.5} color={colors.muted}>
            {dot(
              item.dueDate && `Due ${fullDay(item.dueDate)}`,
              item.optional && 'Optional',
              item.refundable && 'Given back on leaving',
            )}
          </AppText>
        )}
        {onChange && (
          <View style={styles.tools}>
            <Pressable
              onPress={onChange}
              accessibilityRole="button"
              accessibilityLabel={`Change ${item.name}`}
              hitSlop={8}
            >
              <AppText size={12.5} weight={700} color={colors.link}>
                Change
              </AppText>
            </Pressable>
            <Pressable
              onPress={onRemove}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${item.name}`}
              hitSlop={8}
            >
              <AppText size={12.5} weight={700} color={colors.danger}>
                Remove
              </AppText>
            </Pressable>
          </View>
        )}
      </View>
      <AppText size={14} weight={700}>
        {rupees(amountFor(item, who))}
      </AppText>
    </View>
  );
}

function Plan({
  klass,
  section,
  who,
  onPlan,
  onDiscount,
}: {
  klass: ClassFees;
  section: FeeSection;
  who: StudentType;
  onPlan?: () => void;
  onDiscount?: () => void;
}) {
  const { plan, fullPay } = klass;
  const yearly = klass.totals.yearly || klass.totals.oldYearly;
  return (
    <>
      <SectionTitle title={section.name} />
      <Card style={styles.card}>
        {plan ? (
          <>
            <AppText size={13} weight={700}>
              {PLAN_TYPES.find(t => t.id === plan.type)?.label ?? 'Custom'}
            </AppText>
            {plan.instalments.map(i => {
              const [day, amount] = instalmentWords(i, who);
              return (
                <View key={i.dueDate} style={styles.line}>
                  <AppText size={13} color={colors.muted} style={styles.flex}>
                    {day}
                  </AppText>
                  <AppText size={13} weight={700}>
                    {amount}
                  </AppText>
                </View>
              );
            })}
            {!plan.matches && (
              <Note
                text="The instalments do not add up to the yearly fee any more."
                tone="red"
              />
            )}
          </>
        ) : (
          <AppText size={13} color={colors.muted}>
            {yearly > 0
              ? 'Not set: the yearly fee is asked at once.'
              : 'Add a yearly fee first.'}
          </AppText>
        )}
        {fullPay && (
          <Note
            text={`${
              fullPay.percent
            }% off when the year is paid at once by ${fullDay(
              fullPay.lastDay,
            )}`}
            tone="green"
            icon="rupee"
          />
        )}
        {yearly > 0 && onPlan && (
          <View style={styles.line}>
            <View style={styles.flex}>
              <AppButton
                title={plan ? 'Change' : 'Set'}
                ghost
                accessibilityLabel="Change how the yearly fee is paid"
                onPress={onPlan}
              />
            </View>
            <View style={styles.flex}>
              <AppButton
                title="Discount"
                ghost
                accessibilityLabel="Discount for paying at once"
                onPress={onDiscount!}
              />
            </View>
          </View>
        )}
      </Card>
    </>
  );
}

export function ClassFeesScreen({
  id,
  name,
  onBack,
}: {
  id: string;
  name: string;
  onBack: () => void;
}) {
  const user = useSession(s => s.user);
  const [who, setWho] = useState<StudentType>('new');
  const [asking, setAsking] = useState<AskSpec | null>(null);
  const query = useQuery({
    queryKey: feeStructureKey,
    queryFn: () => read<FeeStructure>('/fees/structure'),
  });
  const s = query.data;
  const klass = s?.classes.find(c => c.id === id);
  const year = s?.year;
  const manages = !!user && canOnSchool(user, 'fees.manage') && !!year;
  return (
    <PageScreen
      title={name}
      sub={year ? `Fees ${year.name}` : 'Fees'}
      onBack={onBack}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
    >
      {query.isPending ? (
        <Skeleton height={220} />
      ) : !s || !klass || !year ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <TopOn value={who} />
          <Segments items={WHO} value={who} onChange={setWho} />
          <Card style={styles.line}>
            <AppText size={13} weight={600} style={styles.flex}>
              Total in the year
            </AppText>
            <AppText size={18} weight={800} color={colors.link}>
              {rupees(
                who === 'new'
                  ? klass.totals.newStudent
                  : klass.totals.existingStudent,
              )}
            </AppText>
          </Card>
          {s.sections.map(section => {
            if (section.kind === 'plan') {
              return (
                <Plan
                  key={section.id}
                  klass={klass}
                  section={section}
                  who={who}
                  onPlan={
                    manages
                      ? () => setAsking(askClassPlan(klass, year))
                      : undefined
                  }
                  onDiscount={
                    manages
                      ? () => setAsking(askFullPay(klass, year))
                      : undefined
                  }
                />
              );
            }
            const items = klass.items.filter(i => i.sectionId === section.id);
            return (
              <React.Fragment key={section.id}>
                <SectionTitle title={section.name} />
                <Card style={styles.card}>
                  {items.length === 0 && (
                    <AppText size={13} color={colors.muted}>
                      No fee yet
                    </AppText>
                  )}
                  {items.map(item => (
                    <Fee
                      key={item.id}
                      item={item}
                      who={who}
                      onChange={
                        manages
                          ? () => setAsking(askFee(klass, year, section, item))
                          : undefined
                      }
                      onRemove={() => setAsking(askRemoveFee(klass, item))}
                    />
                  ))}
                  {manages && (
                    <AppButton
                      title="Add fee"
                      icon="plus"
                      ghost
                      accessibilityLabel={`Add to ${section.name}`}
                      onPress={() => setAsking(askFee(klass, year, section))}
                    />
                  )}
                </Card>
              </React.Fragment>
            );
          })}
          {user && canOnSchool(user, 'fees.collect', 'fees.manage') && (
            <RteBplFees classId={klass.id} />
          )}
          {manages &&
            (klass.items.length > 0 ||
              s.classes.some(c => c.items.length > 0)) &&
            s.classes.length > 1 && (
              <AppButton
                title={
                  klass.items.length > 0
                    ? 'Copy to other classes'
                    : 'Copy from another class'
                }
                ghost
                onPress={() => setAsking(askCopyFees(klass, s.classes))}
              />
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
  card: { gap: 10 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  fee: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  tools: { flexDirection: 'row', gap: 18, paddingTop: 6 },
});
