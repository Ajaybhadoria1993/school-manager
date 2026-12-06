/** One of my letters as the school wrote it: the school's header, number and day, the words, and who signs. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { colors } from '@/core/theme/theme';
import { fullDay } from '@/features/pages/format';
import { AppText } from '@/shared/ui/AppText';
import { Card } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { officeApi } from '../api';
import { LETTER_NAMES, schoolLines } from '../model';

export function LetterScreen({
  id,
  onBack,
}: {
  id: string;
  onBack: () => void;
}) {
  const query = useQuery({
    queryKey: ['office', 'letter', id],
    queryFn: () => officeApi.letter(id),
  });
  const l = query.data;
  const name = l ? LETTER_NAMES[l.kind] : 'Letter';
  return (
    <PageScreen title={name} sub={l?.number} onBack={onBack}>
      {query.isPending ? (
        <Skeleton />
      ) : !l ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Card style={styles.sheet}>
          <AppText size={16} weight={800} style={styles.centre}>
            {l.school.name}
          </AppText>
          {!!l.school.address && (
            <AppText size={12} color={colors.muted} style={styles.centre}>
              {l.school.address}
            </AppText>
          )}
          {!!schoolLines(l.school) && (
            <AppText size={11.5} color={colors.muted} style={styles.centre}>
              {schoolLines(l.school)}
            </AppText>
          )}
          <View style={styles.meta}>
            <AppText size={12.5}>{`No. ${l.number}`}</AppText>
            <AppText size={12.5}>{`Date ${fullDay(l.issuedOn)}`}</AppText>
          </View>
          <AppText size={14} weight={800} style={styles.centre}>
            {name.toUpperCase()}
          </AppText>
          <AppText size={13.5} style={styles.body} selectable>
            {l.body}
          </AppText>
          <View style={styles.signs}>
            {l.kind === 'joining' ? (
              <AppText size={11.5} color={colors.muted}>
                {`Signature of ${l.person.name}`}
              </AppText>
            ) : (
              <View />
            )}
            <AppText size={11.5} color={colors.muted}>
              {`Principal${l.principalName ? `: ${l.principalName}` : ''}`}
            </AppText>
          </View>
        </Card>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: 10 },
  centre: { textAlign: 'center' },
  meta: { flexDirection: 'row', justifyContent: 'space-between' },
  body: { lineHeight: 21 },
  signs: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 24,
  },
});
