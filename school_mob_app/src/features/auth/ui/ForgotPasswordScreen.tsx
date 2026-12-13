import React, { useState } from 'react';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { apiErrorMessage } from '@/core/network/apiClient';
import { useRootNavigation, type RootRoutes } from '@/navigation/routes';
import { AppButton } from '@/shared/ui/AppButton';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { Card, Note } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { authApi } from '../api';
import { emailProblem } from '../model';

export function ForgotPasswordScreen() {
  const navigation = useRootNavigation();
  const route = useRoute<RouteProp<RootRoutes, 'ForgotPassword'>>();
  const [email, setEmail] = useState(route.params?.email ?? '');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const problem = emailProblem(email);

  const send = async () => {
    setTried(true);
    setError(null);
    if (problem || busy) {
      return;
    }
    setBusy(true);
    try {
      const { ttlMinutes } = await authApi.forgotPassword(email.trim());
      setSent(
        `If this email has a login, a reset link is on its way.${
          ttlMinutes ? ` It works for ${ttlMinutes} minutes.` : ''
        }`,
      );
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageScreen
      title="Forgot password"
      sub="We send a reset link to your email"
      onBack={() => navigation.goBack()}
    >
      <Card style={{ gap: 14, padding: 18 }}>
        <AppTextInput
          label="Email"
          icon="mail"
          value={email}
          onChangeText={text => {
            setEmail(text.toLowerCase());
            setSent(null);
          }}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          error={tried ? problem : null}
        />
        <AppButton
          title="Send reset link"
          icon="send"
          onPress={() => void send()}
          loading={busy}
        />
      </Card>
      {error ? <Note text={error} tone="red" icon="shield" /> : null}
      {sent ? <Note text={sent} tone="green" icon="check" /> : null}
    </PageScreen>
  );
}
