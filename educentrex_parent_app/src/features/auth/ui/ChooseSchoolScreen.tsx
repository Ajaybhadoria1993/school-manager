/** A number that is a parent's in more than one school: which one? */
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiErrorMessage } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import { colors } from '@/core/theme/theme';
import { useRootNavigation, useRootRoute } from '@/navigation/routes';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import { Chevron, IconTile } from '@/shared/ui/kit';
import { authApi } from '../api';
import { ErrorLine } from './parts';

export function ChooseSchoolScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useRootNavigation();
  const { selectionToken, schools } = useRootRoute<'ChooseSchool'>().params;
  const signIn = useSession(s => s.signIn);
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = async (tenantId: string) => {
    if (chosen) {
      return;
    }
    setChosen(tenantId);
    setError(null);
    try {
      await signIn(await authApi.selectSchool(selectionToken, tenantId));
    } catch (e) {
      setError(apiErrorMessage(e));
      setChosen(null);
    }
  };

  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20 },
        ]}
      >
        <Pressable
          onPress={() => navigation.popToTop()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={10}
          style={styles.back}
        >
          <Icon name="back" size={22} />
        </Pressable>
        <AppText size={24} weight={700} accessibilityRole="header">
          Choose your school
        </AppText>
        {error ? <ErrorLine text={error} /> : null}
        {schools.map(school => {
          const where = [school.branch, school.medium]
            .filter(Boolean)
            .join(' · ');
          return (
            <Pressable
              key={school.tenantId}
              onPress={() => void choose(school.tenantId)}
              accessibilityRole="button"
              accessibilityLabel={[school.name, where]
                .filter(Boolean)
                .join(', ')}
              style={styles.school}
            >
              <IconTile icon="school" />
              <View style={styles.words}>
                <AppText size={15} weight={700}>
                  {school.name}
                </AppText>
                {where ? (
                  <AppText size={12} weight={600} color={colors.link}>
                    {where}
                  </AppText>
                ) : null}
                <AppText size={12} color={colors.muted}>
                  {school.children.join(', ')}
                </AppText>
              </View>
              {chosen === school.tenantId ? (
                <ActivityIndicator color={colors.navy} />
              ) : (
                <Chevron />
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.white },
  content: { paddingHorizontal: 20, gap: 14 },
  back: { width: 40, height: 40, justifyContent: 'center' },
  school: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#f9f7fe',
  },
  words: { flex: 1, gap: 2 },
});
