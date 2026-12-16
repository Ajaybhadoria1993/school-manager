/** Sign in with the mobile number the school registered. */
import React, { useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  ScrollView,
  StatusBar,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiErrorMessage } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import { colors, font } from '@/core/theme/theme';
import { openPrivacy, openTerms } from '@/core/utils/legal';
import { useRootNavigation } from '@/navigation/routes';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import { authApi } from '../api';
import { cleanMobile, isMobile, MOBILE_LENGTH } from '../model';
import { BrandName, ErrorLine, Logo } from './parts';

export function LoginScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useRootNavigation();
  const notice = useSession(s => s.notice);
  const [mobile, setMobile] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = mobile.length === MOBILE_LENGTH && !busy;

  const submit = async () => {
    if (!ready) {
      return;
    }
    if (!isMobile(mobile)) {
      setError('Enter a 10 digit mobile number.');
      return;
    }
    setError(null);
    setBusy(true);
    Keyboard.dismiss();
    try {
      const sent = await authApi.sendOtp(mobile);
      navigation.navigate('Otp', {
        mobile,
        wait: sent.resendAfterSeconds,
        devOtp: sent.devOtp,
      });
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const said = error ?? notice;

  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + 36, paddingBottom: insets.bottom + 20 },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.brand}>
            <Logo width={128} />
            <BrandName size={28} />
          </View>
          <View style={styles.heading}>
            <AppText size={22} weight={700} accessibilityRole="header">
              Welcome Back! 👋
            </AppText>
            <AppText size={14} color={colors.muted}>
              Enter your mobile number to proceed
            </AppText>
          </View>

          <View style={styles.field}>
            <AppText size={13} weight={700}>
              Mobile Number
            </AppText>
            <View style={styles.box}>
              <AppText size={15} weight={700}>
                +91
              </AppText>
              <View style={styles.divider} />
              <TextInput
                accessibilityLabel="Mobile Number"
                style={styles.input}
                value={mobile}
                onChangeText={text => {
                  setMobile(cleanMobile(text));
                  setError(null);
                }}
                onSubmitEditing={() => void submit()}
                keyboardType="number-pad"
                autoComplete="tel"
                textContentType="telephoneNumber"
                placeholder="Enter mobile number"
                placeholderTextColor={colors.chevron}
                returnKeyType="go"
                maxFontSizeMultiplier={1.3}
              />
            </View>
            {said ? <ErrorLine text={said} /> : null}
          </View>

          <AppButton
            title="Continue"
            onPress={() => void submit()}
            disabled={!ready}
            loading={busy}
          />

          <View style={styles.spacer} />
          <AppText size={13} color={colors.muted} style={styles.terms}>
            By continuing, you agree to our{'\n'}
            <AppText
              size={13}
              weight={700}
              color={colors.link}
              accessibilityRole="link"
              onPress={openTerms}
            >
              Terms & Conditions
            </AppText>{' '}
            and{' '}
            <AppText
              size={13}
              weight={700}
              color={colors.link}
              accessibilityRole="link"
              onPress={openPrivacy}
            >
              Privacy Policy
            </AppText>
          </AppText>
          <View style={styles.spacer} />
          <View style={styles.secure}>
            <Icon name="lock" size={18} color={colors.orange} />
            <AppText size={14} weight={600} color={colors.muted}>
              100% Secure & Encrypted
            </AppText>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.white },
  flex: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 24, gap: 22 },
  brand: { alignItems: 'center', gap: 4 },
  heading: { gap: 4 },
  field: { gap: 8 },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 54,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#f7f9fe',
  },
  divider: { width: 1, height: 24, backgroundColor: colors.border },
  input: {
    flex: 1,
    alignSelf: 'stretch',
    ...font(600),
    fontSize: 16,
    color: colors.ink,
    paddingVertical: 8,
    paddingHorizontal: 0,
  },
  spacer: { flex: 1 },
  terms: { textAlign: 'center', lineHeight: 21 },
  secure: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#f7f9fe',
  },
});
