/**
 * A driver's home (2026-12-15, owner: only the main things for a driver login): the school's name, then the trip: the bus the school gave,
 * its route with the stops and times, Start / Pause / Resume / End. No leave, letters, documents or salary here; the day's attendance stays.
 */
import { FeatureGate } from '@/shared/ui/FeatureGate';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSession, useUser } from '@/core/session/sessionStore';
import { colors } from '@/core/theme/theme';
import { MyTripCard } from '@/features/trip/ui/MyTripCard';
import { AppText } from '@/shared/ui/AppText';
import { Card, IconTile } from '@/shared/ui/kit';
import { HomeShell } from './HomeShell';
import { MyDayCard } from './MyDayCard';

export function DriverHome({ onProfile }: { onProfile: () => void }) {
  const user = useUser();
  const school = useSession(s => s.tenant?.name);
  return (
    <HomeShell onProfile={onProfile}>
      <Card style={styles.school}>
        <IconTile icon="bus" tone="blue" size={46} />
        <View style={styles.text}>
          <AppText size={11.5} weight={700} color={colors.muted}>
            SCHOOL
          </AppText>
          <AppText size={17} weight={800} numberOfLines={2}>
            {school ?? 'Your school'}
          </AppText>
          <AppText size={12.5} color={colors.muted}>
            {`Driver · ${user.name}`}
          </AppText>
          <AppText size={12.5} color={colors.muted}>
            Live tracking and route details of your bus
          </AppText>
        </View>
      </Card>
      <FeatureGate features={['transport', 'busTracking']}>
        <MyTripCard />
      </FeatureGate>
      <MyDayCard who="staff" />
    </HomeShell>
  );
}

const styles = StyleSheet.create({
  school: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  text: { flex: 1, gap: 1 },
});
