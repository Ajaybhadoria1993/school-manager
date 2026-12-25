/**
 * On top of every home page, for whoever pays the subscription (the web's RenewalBanner): one bar in the last days of the free or paid time and after
 * it, one while students added after a yearly plan are not paid for (red once their 15 days are over). The session says both, so it costs no request.
 * Pressing it opens the website's Subscription page in the phone's browser, where the payment is made.
 */
import React from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { env } from '@/core/config/env';
import { useSession } from '@/core/session/sessionStore';
import { tones } from '@/core/theme/theme';
import { maySubscribe } from '@/core/utils/permissions';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import { renewalBars } from '../renewal';

const openSubscription = () =>
  void Linking.openURL(`${env.origin}/subscription`).catch(() => undefined);

export function RenewalBars() {
  const user = useSession(s => s.user);
  const subscription = useSession(s => s.tenant?.subscription);
  const bars = renewalBars(subscription, !!user && maySubscribe(user));
  if (bars.length === 0) {
    return null;
  }
  return (
    <>
      {bars.map(bar => {
        const [ink, soft] = tones[bar.danger ? 'red' : 'amber'];
        return (
          <Pressable
            key={bar.text}
            onPress={openSubscription}
            accessibilityRole="link"
            accessibilityLabel={`${bar.text} Pay now on the website`}
            style={[styles.bar, { backgroundColor: soft }]}
          >
            <Icon name="bell" size={18} color={ink} />
            <View style={styles.flex}>
              <AppText size={12.5} weight={600} color={ink}>
                {bar.text}
              </AppText>
              <AppText size={12.5} weight={800} color={ink} style={styles.link}>
                Pay now on the website
              </AppText>
            </View>
          </Pressable>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 3 },
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 16,
  },
  link: { textDecorationLine: 'underline' },
});
