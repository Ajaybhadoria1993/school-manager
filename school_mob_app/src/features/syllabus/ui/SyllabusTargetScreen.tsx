/**
 * Syllabus & Target (2026-12-30, the owner: apart from CW & HW): of the whole
 * year, the chapters of each subject the teacher teaches, and by when which of
 * them will be finished.
 */
import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { queryClient } from '@/core/query/queryClient';
import { useUser } from '@/core/session/sessionStore';
import { colors } from '@/core/theme/theme';
import { can } from '@/core/utils/permissions';
import { TARGETS } from '@/features/targets/api';
import { TargetsView } from '@/features/targets/ui/TargetsView';
import { AppText } from '@/shared/ui/AppText';
import { Segments } from '@/shared/ui/filters';
import { PageScreen } from '@/shared/ui/Screen';
import { TopOn } from '@/shared/ui/scrollTop';
import { SYLLABUS } from '../api';
import { SyllabusView } from './SyllabusView';

const TABS = [
  { key: 'syllabus' as const, label: 'Syllabus' },
  { key: 'target' as const, label: 'Target' },
];
const ABOUT = {
  syllabus: 'The chapters of each subject, and how many are done',
  target: 'Which chapters you will finish, and by when',
};

export function SyllabusTargetScreen({ onBack }: { onBack?: () => void }) {
  const canWrite = can(useUser(), 'classwork.manage');
  const [tab, setTab] = useState<'syllabus' | 'target'>('syllabus');
  const key = tab === 'syllabus' ? SYLLABUS : TARGETS;
  const [pulled, setPulled] = useState(false);
  return (
    <PageScreen
      title="Syllabus & Target"
      onBack={onBack}
      refreshing={pulled}
      onRefresh={() => {
        setPulled(true);
        void queryClient
          .invalidateQueries({ queryKey: key })
          .finally(() => setPulled(false));
      }}
    >
      <TopOn value={tab} />
      <Segments items={TABS} value={tab} onChange={setTab} />
      <AppText size={13} weight={600} color={colors.muted} style={styles.about}>
        {ABOUT[tab]}
      </AppText>
      {tab === 'syllabus' ? (
        <SyllabusView canWrite={canWrite} />
      ) : (
        <TargetsView canWrite={canWrite} />
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({ about: { paddingHorizontal: 4 } });
