import { FeatureGate } from '@/shared/ui/FeatureGate';
import React from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import DeviceInfo from 'react-native-device-info';
import { useSession, useUser } from '@/core/session/sessionStore';
import { colors, glass } from '@/core/theme/theme';
import { initialsOf } from '@/core/utils/dates';
import { openDeletion, openPrivacy, openTerms } from '@/core/utils/legal';
import { roleName } from '@/core/utils/permissions';
import { openPage, useRootNavigation } from '@/navigation/routes';
import { AppText } from '@/shared/ui/AppText';
import { Card, IconTile, ListRow, SectionTitle, Tiles } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { useMaySeeHistory } from '@/features/history/ui/HistoryButton';
import { sideName } from '@/features/side/sides';
import { useSides } from '@/features/side/useSides';
import { useHasBus } from '@/features/personbus/useHasBus';
import { useLeavesWaiting } from '@/features/leave/school';
import { menuFor } from '../menu';

/** Which board or branch is open, for a school with more than one. */
function Sides() {
  const all = useSides();
  if (!all) {
    return null;
  }
  const { sides, open, choose } = all;
  return (
    <>
      <SectionTitle title="Board and branch" />
      <View style={styles.chips}>
        {sides.map(side => {
          const on = side.id === open.id;
          return (
            <Pressable
              key={side.id}
              onPress={() => choose(side.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[styles.chip, on && styles.chipOn]}
            >
              <AppText size={12.5} weight={700}>
                {sideName(side, sides)}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

export function MoreScreen() {
  const user = useUser();
  const navigation = useRootNavigation();
  const signOut = useSession(s => s.signOut);
  // Who changed what in the whole school (2026-12-08, owner: "mobile se bhi pata chal jaye kisne kya kab kiya").
  const maySeeHistory = useMaySeeHistory();
  const hasBus = useHasBus(user);
  const leaves = useLeavesWaiting();

  const askSignOut = () =>
    Alert.alert('Sign out?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);

  return (
    <PageScreen title="More" sub={`${user.name} · ${roleName(user)}`} tab>
      <Card style={styles.me}>
        <View style={styles.avatar}>
          <AppText size={19} weight={800} color={colors.link}>
            {initialsOf(user.name)}
          </AppText>
        </View>
        <View style={styles.meText}>
          <AppText size={17} weight={800}>
            {user.name}
          </AppText>
          <AppText size={12} color={colors.muted}>
            {user.email ?? user.username ?? roleName(user)}
          </AppText>
        </View>
      </Card>
      <Sides />
      {menuFor(user, { hasBus }).map(({ group, entries }) => (
        <React.Fragment key={group}>
          <SectionTitle title={group} />
          <Tiles
            stacked
            items={entries.map(item => ({
              label: item.label,
              icon: item.icon,
              tone: item.tone,
              page: item.title,
              count: item.countsLeaves ? leaves : undefined,
              onPress: () => openPage(navigation, item.title),
            }))}
          />
        </React.Fragment>
      ))}
      <SectionTitle title="Account" />
      <FeatureGate features={['calendar']}>
        <ListRow
          lead={<IconTile icon="cal" tone="sky" />}
          title="Calendar"
          onPress={() => navigation.navigate('Calendar')}
        />
      </FeatureGate>
      <ListRow
        lead={<IconTile icon="bell" tone="amber" />}
        title="Notifications"
        onPress={() => navigation.navigate('Notifications')}
      />
      {maySeeHistory ? (
        <ListRow
          lead={<IconTile icon="history" tone="violet" />}
          title="History"
          sub="Who changed what, and when"
          onPress={() =>
            navigation.navigate('History', { label: 'Whole school' })
          }
        />
      ) : null}
      <ListRow
        lead={<IconTile icon="gear" tone="grey" />}
        title="Settings"
        onPress={() => openPage(navigation, 'Settings')}
      />
      <ListRow
        lead={<IconTile icon="file" tone="grey" />}
        title="Privacy Policy"
        onPress={openPrivacy}
      />
      <ListRow
        lead={<IconTile icon="file" tone="grey" />}
        title="Terms of Service"
        onPress={openTerms}
      />
      <ListRow
        lead={<IconTile icon="file" tone="grey" />}
        title="Delete my account"
        onPress={openDeletion}
      />
      <ListRow
        lead={<IconTile icon="out" tone="red" />}
        title="Sign out"
        onPress={askSignOut}
        right={<></>}
      />
      <AppText size={11} color={colors.muted} style={styles.version}>
        EduCentrex {DeviceInfo.getVersion()}
      </AppText>
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  me: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e6eeff',
  },
  meText: { flex: 1, gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    ...glass,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  chipOn: { backgroundColor: colors.orange, borderColor: colors.orange },
  version: { textAlign: 'center' },
});
