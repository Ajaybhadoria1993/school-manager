import React, { useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiErrorMessage } from '@/core/network/apiClient';
import { openPrivacy, openTerms } from '@/core/utils/legal';
import { useSession } from '@/core/session/sessionStore';
import { colors, shadows } from '@/core/theme/theme';
import { useRootNavigation } from '@/navigation/routes';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput, type TextInputRef } from '@/shared/ui/AppTextInput';
import { BrandLoader } from '@/shared/ui/BrandLoader';
import { Gradient } from '@/shared/ui/Gradient';
import { Note } from '@/shared/ui/kit';
import { googleCredential } from '../google';
import { loginProblems } from '../model';
import { BrandName, GoogleMark, Logo } from './Brand';

/** Soft lights over the blue: top right, and a warm one at the left. */
const GLOWS = [
  { id: 'sky', cx: '100%', cy: '12%', r: 260, color: '#74a6ff', opacity: 0.55 },
  { id: 'warm', cx: '0%', cy: '30%', r: 230, color: '#ffbe6e', opacity: 0.28 },
  { id: 'low', cx: '60%', cy: '100%', r: 340, color: '#8cb0ff', opacity: 0.5 },
] as const;

function Glows() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          {GLOWS.map(g => (
            <RadialGradient
              key={g.id}
              id={g.id}
              cx={g.cx}
              cy={g.cy}
              r={g.r}
              gradientUnits="userSpaceOnUse"
            >
              <Stop offset="0" stopColor={g.color} stopOpacity={g.opacity} />
              <Stop offset="1" stopColor={g.color} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        {GLOWS.map(g => (
          <Rect
            key={g.id}
            width="100%"
            height="100%"
            fill={`url(#${g.id})`}
          />
        ))}
      </Svg>
    </View>
  );
}

export function LoginScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useRootNavigation();
  const signIn = useSession(s => s.signIn);
  const signInWithGoogle = useSession(s => s.signInWithGoogle);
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
    Keyboard.dismiss();
    setBusy(true);
    try {
      // On success the app swaps to the signed-in screens by itself.
      await signIn(identifier.trim().toLowerCase(), password);
    } catch (e) {
      setError(apiErrorMessage(e));
      setBusy(false);
    }
  };

  const withGoogle = async () => {
    if (busy) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const credential = await googleCredential();
      if (credential) {
        // On success the app swaps to the signed-in screens by itself.
        await signInWithGoogle(credential);
        return;
      }
    } catch (e) {
      setError(apiErrorMessage(e));
    }
    setBusy(false);
  };

  const said = error ?? notice;

  return (
    <View style={styles.page}>
      <StatusBar barStyle="light-content" />
      <Gradient kind="header" />
      <Glows />
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.brand}>
            <View style={styles.ring}>
              <Logo size={72} />
            </View>
            <View style={styles.name}>
              <BrandName size={32} />
              <AppText size={13} weight={500} color={colors.onHeader}>
                Your school, simplified
              </AppText>
            </View>
          </View>
          <View style={styles.card}>
            <View style={styles.heading}>
              <AppText size={24} weight={800} accessibilityRole="header">
                Welcome back
              </AppText>
              <AppText size={13} color={colors.muted}>
                Sign in to continue to your school
              </AppText>
            </View>
            {said ? <Note text={said} tone="red" icon="shield" /> : null}
            <AppTextInput
              label="Email or username"
              icon="user"
              placeholder="Enter email or username"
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
              placeholder="Enter your password"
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
              iconAfter="arrow"
              onPress={() => void submit()}
              loading={busy}
            />
            <View style={styles.or}>
              <View style={styles.line} />
              <AppText size={12} weight={600} color={colors.chevron}>
                or
              </AppText>
              <View style={styles.line} />
            </View>
            <Pressable
              onPress={() => void withGoogle()}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Continue with Google"
              style={({ pressed }) => [styles.google, pressed && styles.pressed]}
            >
              <GoogleMark size={18} />
              <AppText size={15} weight={700}>
                Continue with Google
              </AppText>
            </Pressable>
          </View>
          <AppText size={12} color={colors.onHeader} style={styles.legal}>
            By signing in, you agree to our{'\n'}
            <AppText
              size={12}
              weight={700}
              color={colors.white}
              accessibilityRole="link"
              onPress={openTerms}
            >
              Terms of Service
            </AppText>{' '}
            and{' '}
            <AppText
              size={12}
              weight={700}
              color={colors.white}
              accessibilityRole="link"
              onPress={openPrivacy}
            >
              Privacy Policy
            </AppText>
          </AppText>
        </ScrollView>
      </KeyboardAvoidingView>
      {busy && (
        // Over the whole page until the app swaps to the signed-in screens.
        <View style={styles.waiting}>
          <BrandLoader label="Signing in" />
        </View>
      )}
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
    gap: 24,
  },
  brand: { alignItems: 'center', gap: 14 },
  ring: {
    padding: 6,
    borderRadius: 28,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  name: { alignItems: 'center', gap: 2 },
  heading: { gap: 2 },
  or: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  google: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 50,
    borderRadius: 17,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: { opacity: 0.7 },
  legal: { textAlign: 'center', lineHeight: 20 },
  card: {
    gap: 14,
    padding: 22,
    borderRadius: 28,
    backgroundColor: colors.white,
    ...shadows.logo,
  },
  forgot: { alignSelf: 'flex-end' },
  waiting: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10,24,64,0.72)',
  },
});
