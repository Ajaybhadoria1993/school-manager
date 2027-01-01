/**
 * "Before you chat": the rules of Chat and the terms, agreed to once by each person on this phone before they read or write anything. Google
 * Play asks for it in every app where people write to each other. Raise VERSION when the rules change, and everybody is asked again.
 */
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { create } from 'zustand';
import { useSession } from '@/core/session/sessionStore';
import { prefs } from '@/core/storage/prefs';
import { colors } from '@/core/theme/theme';
import { openTerms } from '@/core/utils/legal';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Card, IconTile } from '@/shared/ui/kit';
import type { IconName } from '@/shared/ui/Icon';
import { PageScreen } from '@/shared/ui/Screen';
import { Skeleton } from '@/shared/ui/states';

const VERSION = '1';
const keyOf = (userId: string) => `chatTerms.${userId}`;

/** Who has agreed, by login; nothing for one while the phone is still asked. */
export const useChatTerms = create<Record<string, boolean>>(() => ({}));

const RULES: { icon: IconName; text: string }[] = [
  {
    icon: 'chat',
    text: 'Be polite. Abuse, threats, bullying and indecent messages are not allowed.',
  },
  {
    icon: 'lock',
    text: "Do not send spam, and do not share other people's private details.",
  },
  {
    icon: 'flag',
    text: 'You can report or block anyone who writes badly to you. The school looks at every report.',
  },
];

export function ChatTerms({
  onBack,
  tab,
  children,
}: {
  onBack?: () => void;
  /** Chat as one of the bottom bar's pages. */
  tab?: boolean;
  children: React.ReactNode;
}) {
  const me = useSession(s => s.user?.id) ?? '';
  const agreed = useChatTerms(s => s[me]);
  useEffect(() => {
    if (agreed !== undefined) {
      return;
    }
    const say = (yes: boolean) => useChatTerms.setState({ [me]: yes });
    prefs
      .getString(keyOf(me))
      .then(kept => say(kept === VERSION))
      .catch(() => say(false));
  }, [agreed, me]);

  if (agreed) {
    return <>{children}</>;
  }
  const agree = () => {
    useChatTerms.setState({ [me]: true });
    prefs.setString(keyOf(me), VERSION).catch(() => undefined);
  };
  return (
    <PageScreen title="Chat" onBack={onBack} tab={tab}>
      {agreed === undefined ? (
        <Skeleton />
      ) : (
        <Card style={styles.card}>
          <AppText size={17} weight={700}>
            Before you chat
          </AppText>
          {RULES.map(rule => (
            <View key={rule.icon} style={styles.rule}>
              <IconTile icon={rule.icon} size={38} />
              <AppText size={14} style={styles.words}>
                {rule.text}
              </AppText>
            </View>
          ))}
          <AppText size={13} color={colors.muted}>
            By continuing, you agree to the{' '}
            <AppText
              size={13}
              weight={700}
              color={colors.link}
              accessibilityRole="link"
              onPress={openTerms}
            >
              Terms of Service
            </AppText>
            . Anyone who breaks them can lose Chat.
          </AppText>
          <AppButton title="Agree and continue" onPress={agree} />
        </Card>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14, padding: 18 },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  words: { flex: 1 },
});
