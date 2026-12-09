/**
 * One student's fees on the phone (2026-12-07, owner: "mobile app mein bhi student page par fees dikhao"), opened by Open fees on the
 * student's page: the year's figures, the next fee, the fees asked now, what the school should know, the receipts (a cheque cleared or
 * bounced, a late fine let go: fees.manage), and Collect fee for whoever takes payments. Whoever may only look (fees.view) only looks.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { useSession } from '@/core/session/sessionStore';
import { canOnSchool } from '@/core/utils/permissions';
import { AppButton } from '@/shared/ui/AppButton';
import { Card } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { parentMobile } from '../model';
import {
  FeeAccountBlock,
  FeeFigures,
  NowLines,
  useFeeAccount,
} from './FeeAccountParts';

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
  }) => void;
}) {
  const user = useSession(s => s.user);
  const collects = !!user && canOnSchool(user, 'fees.collect');
  const account = useFeeAccount(studentId);
  const a = account.data;
  return (
    <PageScreen
      title={a ? `Fees ${a.year.name}` : 'Fees'}
      sub={name}
      onBack={onBack}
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
          <Card style={styles.card}>
            <FeeFigures account={a} />
            <NowLines account={a} />
          </Card>
          {collects && (
            <AppButton
              title={a.totals.due > 0 ? 'Collect fee' : 'Take advance'}
              icon="rupee"
              onPress={() =>
                onCollect({
                  studentId,
                  name,
                  dueNow: a.totals.dueNow,
                  mobile: parentMobile(a),
                })
              }
            />
          )}
          <FeeAccountBlock
            studentId={studentId}
            name={name}
            mobile={parentMobile(a)}
          />
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({ card: { gap: 12 } });
