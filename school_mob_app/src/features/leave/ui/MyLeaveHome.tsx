/**
 * My leave on a teacher's or a staff member's home (2026-12-30, the owner: "header per bhi dikhao leave ka status"): how the last one stands in the
 * header, and the ones that matter now on the page with the school's answer. Nothing while there is none to say.
 */
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useFeatureOff } from '@/core/features/features';
import { queryKeys } from '@/core/query/keys';
import { useUser } from '@/core/session/sessionStore';
import { todayInIndia } from '@/core/utils/dates';
import { seesPage } from '@/features/more/menu';
import { openPage, useRootNavigation } from '@/navigation/routes';
import { Pill, SectionTitle } from '@/shared/ui/kit';
import { leaveApi } from '../api';
import { leavesOnHome, leaveSpan, STATUS_TONE, STATUS_WORD } from '../model';
import { LeaveCard } from './LeaveCard';

const SHOWN = 3;

function useMyLeaveOnHome() {
  const user = useUser();
  const off = useFeatureOff('leave');
  const query = useQuery({
    queryKey: queryKeys.myLeaves,
    queryFn: leaveApi.mine,
    enabled: !off && seesPage(user, 'My leave'),
  });
  return leavesOnHome(query.data ?? [], todayInIndia());
}

/** "Leave 31 Dec: Pending" under the school's name. */
export function MyLeaveChip() {
  const navigation = useRootNavigation();
  const latest = useMyLeaveOnHome()[0];
  if (!latest) {
    return null;
  }
  const words = `Leave ${leaveSpan(latest)}: ${STATUS_WORD[latest.status]}`;
  return (
    <Pressable
      onPress={() => openPage(navigation, 'My leave')}
      accessibilityRole="button"
      accessibilityLabel={words}
      hitSlop={8}
      style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
    >
      <Pill text={words} tone={STATUS_TONE[latest.status]} />
    </Pressable>
  );
}

export function MyLeaveCards() {
  const navigation = useRootNavigation();
  const leaves = useMyLeaveOnHome().slice(0, SHOWN);
  if (leaves.length === 0) {
    return null;
  }
  const open = () => openPage(navigation, 'My leave');
  return (
    <>
      <SectionTitle title="My leave" link="See all" onPress={open} />
      {leaves.map(leave => (
        <LeaveCard key={leave.id} leave={leave} onPress={open} />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  chip: { alignSelf: 'flex-start' },
  pressed: { opacity: 0.7 },
});
