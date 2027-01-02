/**
 * On Home, Notifications and Chat, while this phone shows none of the app's notifications: an absence or a message would come unheard. A press
 * opens the app's page in the phone's settings.
 */
import React, { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { pushIsOff, startPush } from '@/core/services/pushService';
import { useAppInFront } from '@/core/utils/appInFront';
import { IconTile, ListRow } from '@/shared/ui/kit';

export function NotificationsOff() {
  const inFront = useAppInFront();
  const [off, setOff] = useState(false);
  useEffect(() => {
    if (!inFront) {
      return;
    }
    void pushIsOff().then(now => {
      setOff(now);
      // Just switched on in the settings: the server is told of this phone now, not at the next start of the app.
      if (off && !now) {
        void startPush();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inFront]);

  return off ? (
    <ListRow
      lead={<IconTile icon="bell" tone="amber" />}
      title="Notifications are off on this phone"
      sub="Turn them on, or you will not know when your child is absent or a message comes."
      onPress={() => void Linking.openSettings()}
    />
  ) : null;
}
