/** The 6 digit code from WhatsApp. The sixth digit sends it. */
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiErrorMessage } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import { colors } from '@/core/theme/theme';
import { useRootNavigation, useRootRoute } from '@/navigation/routes';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import { authApi } from '../api';
import { OTP_LENGTH } from '../model';
import { ErrorLine } from './parts';

const WHY = [
  'Secure your account',
  'Only you can see your child',
  'No password to remember',
];

export function OtpScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useRootNavigation();
  const { mobile, wait, devOtp } = useRootRoute<'Otp'>().params;
  const signIn = useSession(s => s.signIn);
  const [code, setCode] = useState('');
  const [left, setLeft] = useState(wait);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [testCode, setTestCode] = useState(devOtp);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<React.ComponentRef<typeof TextInput>>(null);
  const checking = useRef(false);

  useEffect(() => {
    if (left <= 0) {
      return;
    }
    const timer = setTimeout(() => setLeft(s => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);

  const verify = async (otp: string) => {
    if (checking.current) {
      return;
    }
    checking.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await authApi.verifyOtp(mobile, otp);
      if (result.chooseSchool) {
        navigation.replace('ChooseSchool', {
          selectionToken: result.selectionToken,
          schools: result.schools,
        });
      } else {
        // The app swaps to the signed-in pages by itself.
        await signIn(result);
      }
    } catch (e) {
      setError(apiErrorMessage(e));
      setCode('');
      setBusy(false);
      checking.current = false;
      box.current?.focus();
    }
  };

  const type = (text: string) => {
    const next = text.replace(/\D/g, '').slice(0, OTP_LENGTH);
    setCode(next);
    if (next) {
      setError(null);
    }
    if (next.length === OTP_LENGTH) {
      void verify(next);
    }
  };

  const resend = async () => {
    setResending(true);
    setError(null);
    setCode('');
    try {
      const sent = await authApi.resendOtp(mobile);
      setTestCode(sent.devOtp);
      setLeft(sent.resendAfterSeconds);
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setResending(false);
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
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          onPress={() => navigation.goBack()}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={10}
          style={styles.back}
        >
          <Icon name="back" size={22} />
        </Pressable>
        <View style={styles.heading}>
          <AppText size={24} weight={700} accessibilityRole="header">
            Verify Phone Number
          </AppText>
          <AppText size={14} color={colors.muted}>
            If your child studies in a school on EduCentrex, a 6-digit OTP is
            sent on WhatsApp to{' '}
            <AppText size={14} weight={700}>
              +91 {mobile}
            </AppText>
          </AppText>
        </View>

        {/* One text box over the six squares, so paste and the keyboard's suggestion fill them all. */}
        <View style={styles.cells}>
          {Array.from({ length: OTP_LENGTH }, (_, i) => (
            <View
              key={i}
              style={[
                styles.cell,
                code.length > i && styles.filled,
                code.length === i && !busy && styles.next,
              ]}
            >
              <AppText size={22} weight={700}>
                {code[i] ?? ''}
              </AppText>
            </View>
          ))}
          <TextInput
            ref={box}
            accessibilityLabel="OTP"
            style={styles.hidden}
            value={code}
            onChangeText={type}
            editable={!busy}
            autoFocus
            caretHidden
            keyboardType="number-pad"
            autoComplete="sms-otp"
            textContentType="oneTimeCode"
          />
        </View>

        <View style={styles.middle}>
          {busy || resending ? (
            <ActivityIndicator color={colors.navy} />
          ) : left > 0 ? (
            <AppText size={13} color={colors.muted}>
              {`Resend OTP in ${left}s`}
            </AppText>
          ) : (
            <Pressable
              onPress={() => void resend()}
              accessibilityRole="button"
              accessibilityLabel="Resend OTP"
              hitSlop={10}
            >
              <AppText size={14} weight={700} color={colors.link}>
                Resend OTP
              </AppText>
            </Pressable>
          )}
        </View>

        {error ? <ErrorLine text={error} /> : null}
        {testCode ? (
          // Only a test server without WhatsApp sends the code back.
          <AppText size={13} weight={700} color={colors.muted}>
            {`Test server code: ${testCode}`}
          </AppText>
        ) : null}

        <View style={styles.why}>
          <View style={styles.whyWords}>
            <AppText size={16} weight={700}>
              Why verify?
            </AppText>
            {WHY.map(line => (
              <View key={line} style={styles.point}>
                <Icon name="check" size={14} color={colors.orange} stroke={3} />
                <AppText size={13} weight={600} color={colors.muted}>
                  {line}
                </AppText>
              </View>
            ))}
          </View>
          <Icon name="shield" size={64} color={colors.link} stroke={1.3} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.white },
  content: { flexGrow: 1, paddingHorizontal: 24, gap: 24 },
  back: { width: 40, height: 40, justifyContent: 'center' },
  heading: { gap: 8 },
  cells: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  cell: {
    flex: 1,
    height: 58,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: '#f7f9fe',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filled: { borderColor: '#8fb0f7', backgroundColor: '#e6eeff' },
  next: { borderColor: colors.link, borderWidth: 2 },
  hidden: { ...StyleSheet.absoluteFill, opacity: 0 },
  middle: { alignItems: 'center', minHeight: 22 },
  why: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 16,
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#f7f9fe',
  },
  whyWords: { flex: 1, gap: 8 },
  point: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
