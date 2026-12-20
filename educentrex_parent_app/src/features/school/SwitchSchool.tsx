/** A parent with children in more than one school moves between them here, without a new code. */
import React, { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import { colors } from '@/core/theme/theme';
import { Icon } from '@/shared/ui/Icon';
import { IconTile, ListRow } from '@/shared/ui/kit';
import { SheetWindow } from '@/shared/ui/SheetWindow';
import { authApi } from '../auth/api';
import { ErrorLine } from '../auth/ui/parts';

/** The schools the parent's number opens; more than one is what makes a switch worth offering. */
export function useMySchools() {
  const query = useQuery({ queryKey: ['schools'], queryFn: authApi.schools });
  const schools = query.data ?? [];
  return { schools, canSwitch: schools.length > 1 };
}

export function SwitchSchoolSheet({ onClose }: { onClose: () => void }) {
  const { schools } = useMySchools();
  const switchSchool = useSession(s => s.switchSchool);
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = async (tenantId: string) => {
    if (chosen) {
      return;
    }
    setChosen(tenantId);
    setError(null);
    try {
      // The pages start again for the other school, so this window goes with them.
      await switchSchool(tenantId);
    } catch (e) {
      setError(apiErrorMessage(e));
      setChosen(null);
    }
  };

  return (
    <SheetWindow title="Switch school" onClose={onClose}>
      {error ? <ErrorLine text={error} /> : null}
      {schools.map(school => (
        <ListRow
          key={school.tenantId}
          lead={<IconTile icon="school" />}
          title={school.name}
          sub={[school.branch, school.medium, school.children.join(', ')]
            .filter(Boolean)
            .join(' · ')}
          right={
            chosen === school.tenantId ? (
              <ActivityIndicator color={colors.navy} />
            ) : school.current ? (
              <Icon name="check" size={18} color={colors.navy} />
            ) : undefined
          }
          onPress={
            school.current ? undefined : () => void choose(school.tenantId)
          }
        />
      ))}
    </SheetWindow>
  );
}
