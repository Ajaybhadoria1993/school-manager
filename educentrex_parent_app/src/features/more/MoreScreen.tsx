/** Every page the bottom bar has no room for. */
import React, { useState } from 'react';
import { useSession } from '@/core/session/sessionStore';
import { may } from '@/core/session/types';
import type { Tone } from '@/core/theme/theme';
import { openDeletion, openPrivacy, openTerms } from '@/core/utils/legal';
import { useRootNavigation } from '@/navigation/routes';
import { AppButton } from '@/shared/ui/AppButton';
import type { IconName } from '@/shared/ui/Icon';
import { IconTile, ListRow } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { useChatUnread } from '../chat/api';
import { useBus } from '../child/api';
import { useChild } from '../child/ChildPage';
import { confirmSignOut } from '../profile/signOut';
import { SwitchSchoolSheet, useMySchools } from '../school/SwitchSchool';

type Page =
  | 'Profile'
  | 'Timetable'
  | 'Performance'
  | 'Bus'
  | 'Fees'
  | 'Leave'
  | 'Calendar'
  | 'Notifications'
  | 'Chat'
  | 'IdCard'
  | 'ChildDocuments'
  | 'Pickup';

/** "School bus" only for a child who rides it. */
function BusRow({ childId }: { childId: string }) {
  const navigation = useRootNavigation();
  const bus = useBus(childId);
  return bus.data?.assigned ? (
    <ListRow
      lead={<IconTile icon="bus" tone="amber" />}
      title="School bus"
      onPress={() => navigation.navigate('Bus')}
    />
  ) : null;
}

export function MoreScreen() {
  const user = useSession(s => s.user);
  const tenant = useSession(s => s.tenant);
  const navigation = useRootNavigation();
  const { child } = useChild();
  const { canSwitch } = useMySchools();
  const hasChat = useChatUnread() !== null;
  const [switching, setSwitching] = useState(false);

  const row = (
    page: Page,
    title: string,
    icon: IconName,
    tone: Tone,
    shown = true,
  ) =>
    shown ? (
      <ListRow
        lead={<IconTile icon={icon} tone={tone} />}
        title={title}
        onPress={() => navigation.navigate(page)}
      />
    ) : null;

  return (
    <PageScreen title="More" sub={tenant?.name} tab>
      {canSwitch ? (
        <ListRow
          lead={<IconTile icon="swap" tone="brand" />}
          title="Switch school"
          sub={tenant?.name}
          onPress={() => setSwitching(true)}
        />
      ) : null}
      {switching ? (
        <SwitchSchoolSheet onClose={() => setSwitching(false)} />
      ) : null}
      {row('Profile', 'My child', 'user', 'brand')}
      {row('Pickup', 'Pickup', 'usercheck', 'green')}
      {row(
        'Timetable',
        'Time table',
        'clock',
        'pink',
        may(user, 'child.timetable'),
      )}
      {row(
        'Performance',
        'Performance',
        'activity',
        'sky',
        may(user, 'child.exams') || may(user, 'child.diary'),
      )}
      {child && may(user, 'child.transport') ? (
        <BusRow childId={child.id} />
      ) : null}
      {row('Fees', 'Fees', 'rupee', 'green', may(user, 'child.fees'))}
      {row('Leave', 'Leave', 'file', 'red', may(user, 'child.leave'))}
      {row(
        'Calendar',
        'Holidays & events',
        'cal',
        'sky',
        may(user, 'calendar.view'),
      )}
      {row('Chat', 'Chat', 'chat', 'brand', hasChat)}
      {row('Notifications', 'Notifications', 'bell', 'amber')}
      {row('IdCard', 'ID card', 'card', 'brand', may(user, 'child.documents'))}
      {row(
        'ChildDocuments',
        'Documents',
        'folder',
        'sky',
        may(user, 'child.documents'),
      )}
      <ListRow
        lead={<IconTile icon="file" tone="grey" />}
        title="Privacy Policy"
        onPress={openPrivacy}
      />
      <ListRow
        lead={<IconTile icon="file" tone="grey" />}
        title="Terms & Conditions"
        onPress={openTerms}
      />
      <ListRow
        lead={<IconTile icon="file" tone="grey" />}
        title="Delete my account"
        onPress={openDeletion}
      />
      <AppButton title="Sign out" icon="out" ghost onPress={confirmSignOut} />
    </PageScreen>
  );
}
