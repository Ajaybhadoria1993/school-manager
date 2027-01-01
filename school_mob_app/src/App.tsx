import React, { useEffect } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { setSessionEndedHandler } from '@/core/network/apiClient';
import { queryClient } from '@/core/query/queryClient';
import { runFreshInstallGuard } from '@/core/services/freshInstallGuard';
import { hideNativeSplash } from '@/core/services/splash';
import { useSession } from '@/core/session/sessionStore';
import { RootNavigator } from '@/navigation/RootNavigator';
import { BannerHost } from '@/shared/ui/banner';
import { ToastHost } from '@/shared/ui/toast';
import { UploadProgress } from '@/shared/ui/UploadProgress';

setSessionEndedHandler(reason => useSession.getState().end(reason));

/** Before the first page: clear an old install's secrets, then restore the sign-in. */
export async function bootstrap(): Promise<void> {
  await runFreshInstallGuard();
  await useSession.getState().restore();
}

export default function App() {
  useEffect(() => {
    // The JS splash is on screen from the first frame, so the native one can go.
    hideNativeSplash();
    void bootstrap();
  }, []);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <RootNavigator />
        <BannerHost />
        <ToastHost />
        <UploadProgress />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
