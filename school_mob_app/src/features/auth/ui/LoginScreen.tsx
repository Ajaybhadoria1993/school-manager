import React, { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiErrorMessage } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import { colors, shadows } from '@/core/theme/theme';
import { useRootNavigation } from '@/navigation/routes';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput, type TextInputRef } from '@/shared/ui/AppTextInput';
import { Gradient } from '@/shared/ui/Gradient';
import { Note } from '@/shared/ui/kit';
import { loginProblems } from '../model';
import { BrandName, Logo } from './Brand';

export function LoginScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useRootNavigation();
  const signIn = useSession(s => s.signIn);
  const notice = useSession(s => s.notice);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passwordBox = useRef<TextInputRef>(null);
  const problems = loginProblems(identifier, password);

  const submit = async () => {
    setTried(true);
    setError(null);
    if (problems.identifier || problems.password || busy) {
      return;
    }
    setBusy(true);
    try {
      // On success the app swaps to the signed-in screens by itself.
      await signIn(identifier.trim().toLowerCase(), password);
    } catch (e) {
      setError(apiErrorMessage(e));
      setBusy(false);
    }
  };

  const said = error ?? notice;

  return (
    <View style={styles.page}>
      <StatusBar barStyle="light-content" />
      <Gradient kind="header" />
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.brand}>
            <Logo size={76} />
            <BrandName size={30} />
          </View>
          <View style={styles.card}>
            <AppText size={21} weight={800} accessibilityRole="header">
              Welcome back
            </AppText>
            {said ? <Note text={said} tone="red" icon="shield" /> : null}
            <AppTextInput
              label="Email or username"
              icon="user"
              value={identifier}
              onChangeText={text => setIdentifier(text.toLowerCase())}
              autoCapitalize="none"
              autoComplete="username"
              keyboardType="email-address"
              returnKeyType="next"
              onSubmitEditing={() => passwordBox.current?.focus()}
              error={tried ? problems.identifier : null}
            />
            <AppTextInput
              ref={passwordBox}
              label="Password"
              icon="lock"
              password
              value={password}
              onChangeText={setPassword}
              autoCapitalize="none"
              autoComplete="current-password"
              returnKeyType="go"
              onSubmitEditing={() => void submit()}
              error={tried ? problems.password : null}
            />
            <Pressable
              style={styles.forgot}
              hitSlop={10}
              accessibilityRole="link"
              onPress={() =>
                navigation.navigate('ForgotPassword', {
                  email: identifier.includes('@') ? identifier : undefined,
                })
              }
            >
              <AppText size={13} weight={700} color={colors.link}>
                Forgot password?
              </AppText>
            </Pressable>
            <AppButton
              title="Sign in"
              onPress={() => void submit()}
              loading={busy}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  flex: { flex: 1 },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    gap: 28,
  },
  brand: { alignItems: 'center', gap: 12 },
  card: {
    gap: 14,
    padding: 20,
    borderRadius: 28,
    backgroundColor: colors.white,
    ...shadows.logo,
  },
  forgot: { alignSelf: 'flex-end' },
});
