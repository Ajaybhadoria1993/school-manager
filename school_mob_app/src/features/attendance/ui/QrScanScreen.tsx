/**
 * Scanning the school's attendance QR (2026-12-08, asked for: "mobile par proper view do jisse single click par hi scanner open ho"). The camera
 * opens at once; the first code it reads is sent, and the answer fills the screen (Present at 8:10 AM, Left at 2:30 PM, or why not). A code is
 * read once: the camera waits until Scan again.
 * No scan box (2026-12-17, asked for: "koi shape na rahe, camera open ho aur direct scan"): the camera library, with its frame on, reads only a
 * code that lies wholly inside the frame, so the phone had to be held far from the QR. Without the frame a QR anywhere in the view is read.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Camera, CameraType } from 'react-native-camera-kit';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { askCamera } from '@/core/device/camera';
import { apiErrorMessage, errorCode } from '@/core/network/apiClient';
import { queryKeys } from '@/core/query/keys';
import { colors, tones } from '@/core/theme/theme';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { GlassButton } from '@/shared/ui/GlassButton';
import { Icon } from '@/shared/ui/Icon';
import { homeApi, type LeavingEarly } from '@/features/home/api';
import { LeavingEarlyPanel } from '@/features/home/ui/LeavingEarlyPanel';
import { scanWords, type ScanResult } from '@/features/home/model';

type Camera = 'asking' | 'allowed' | 'refused';

export function QrScanScreen({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const client = useQueryClient();
  const [camera, setCamera] = useState<Camera>('asking');
  const [done, setDone] = useState<ScanResult | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  // Scanned on the way out before school ends: the server's question, until it is answered.
  const [early, setEarly] = useState<string | null>(null);
  const read = useRef(false);
  const scanned = useRef('');

  useEffect(() => {
    let live = true;
    void askCamera().then(ok => live && setCamera(ok ? 'allowed' : 'refused'));
    return () => {
      live = false;
    };
  }, []);

  const scan = useMutation({
    mutationFn: (answered?: LeavingEarly) =>
      homeApi.scanQr(scanned.current, answered),
    onSuccess: result => {
      setEarly(null);
      setDone(result);
      void client.invalidateQueries({ queryKey: queryKeys.myDay });
      void client.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: e => {
      if (errorCode(e) === 'EARLY_REASON_NEEDED') {
        setEarly(apiErrorMessage(e));
        return;
      }
      setEarly(null);
      setRefusal(apiErrorMessage(e));
    },
  });

  const onRead = (code: string | undefined) => {
    if (read.current || !code) {
      return;
    }
    read.current = true;
    scanned.current = code.trim();
    scan.mutate(undefined);
  };
  const again = () => {
    setRefusal(null);
    setDone(null);
    setEarly(null);
    read.current = false;
  };

  const answer = done ? scanWords(done) : null;

  return (
    <View style={styles.page}>
      {camera === 'allowed' && !done && !refusal && !early ? (
        <Camera
          style={StyleSheet.absoluteFill}
          cameraType={CameraType.Back}
          scanBarcode
          allowedBarcodeTypes={['qr']}
          onReadCode={(event: { nativeEvent: { codeStringValue?: string } }) =>
            onRead(event.nativeEvent.codeStringValue)
          }
        />
      ) : null}

      <View style={[styles.head, { top: insets.top + 12 }]}>
        <GlassButton icon="back" label="Back" onPress={onBack} />
        <AppText size={17} weight={800} color={colors.white}>
          Scan school QR
        </AppText>
      </View>

      {camera === 'allowed' && !done && !refusal && !early ? (
        <View style={[styles.hint, { bottom: insets.bottom + 40 }]}>
          <AppText
            size={14}
            weight={700}
            color={colors.white}
            style={styles.center}
          >
            {scan.isPending
              ? 'Marking…'
              : 'Point the camera at the QR code at school'}
          </AppText>
        </View>
      ) : null}

      {camera === 'refused' ? (
        <View style={styles.panel}>
          <Icon name="camera" size={44} color={colors.muted} />
          <AppText size={16} weight={800} style={styles.center}>
            The camera is not allowed
          </AppText>
          <AppText size={13} color={colors.muted} style={styles.center}>
            Allow the camera for EduCentrex in the phone settings to scan the QR
            code.
          </AppText>
          <AppButton
            title="Open settings"
            onPress={() => void Linking.openSettings()}
          />
          <AppButton title="Back" ghost onPress={onBack} />
        </View>
      ) : null}

      {early ? (
        <View style={styles.panel} accessibilityLiveRegion="polite">
          <LeavingEarlyPanel
            question={early}
            busy={scan.isPending}
            onSubmit={scan.mutate}
            onBack={onBack}
          />
        </View>
      ) : null}

      {answer ? (
        <View style={styles.panel} accessibilityLiveRegion="polite">
          <View style={[styles.badge, { backgroundColor: tones.green[1] }]}>
            <Icon name="check" size={40} color={tones.green[0]} stroke={2.8} />
          </View>
          <AppText size={20} weight={800} style={styles.center}>
            {answer.title}
          </AppText>
          <AppText size={13} color={colors.muted} style={styles.center}>
            {answer.detail}
          </AppText>
          <AppText size={12} color={colors.muted} style={styles.center}>
            {done?.branchName
              ? `${done.schoolName} · ${done.branchName}`
              : done?.schoolName}
          </AppText>
          <AppButton title="Done" onPress={onBack} />
        </View>
      ) : null}

      {refusal ? (
        <View style={styles.panel} accessibilityLiveRegion="polite">
          <View style={[styles.badge, { backgroundColor: tones.red[1] }]}>
            <Icon name="close" size={40} color={tones.red[0]} stroke={2.8} />
          </View>
          <AppText size={16} weight={800} style={styles.center}>
            Not marked
          </AppText>
          <AppText size={13} color={colors.muted} style={styles.center}>
            {refusal}
          </AppText>
          <AppButton title="Scan again" icon="qr" onPress={again} />
          <AppButton title="Back" ghost onPress={onBack} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#050b1c' },
  head: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  hint: {
    position: 'absolute',
    left: 24,
    right: 24,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  panel: {
    position: 'absolute',
    left: 20,
    right: 20,
    top: '22%',
    borderRadius: 24,
    backgroundColor: colors.white,
    padding: 22,
    gap: 12,
    alignItems: 'stretch',
  },
  badge: {
    alignSelf: 'center',
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: { textAlign: 'center' },
});
