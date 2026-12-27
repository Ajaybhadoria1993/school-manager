/**
 * A person's round photo that opens full size when it is tapped (2026-12-27, the owner: "staff app mein bhi photo click pe badi dikhe"), the
 * way the website's photos do: students, parents, teachers and staff. With no photo the `fallback` shows (the initials), and nothing opens.
 * `authed`: the photo is an address of the API (a pickup's), read with the sign-in's token.
 */
import React, { useEffect, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { tokenStorage } from '@/core/session/tokenStorage';
import { colors } from '@/core/theme/theme';
import { AppText } from './AppText';
import { KeyboardRoom } from './KeyboardRoom';
import { Icon } from './Icon';

export function FacePhoto({
  photo,
  name,
  size = 42,
  fallback,
  authed = false,
}: {
  /** A `data:image/...` address, or (with `authed`) an address of the API; null for none. */
  photo: string | null | undefined;
  name: string;
  size?: number;
  fallback: React.ReactNode;
  authed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    if (!authed || !photo) {
      return;
    }
    let live = true;
    void tokenStorage.readAccessToken().then(t => live && setToken(t));
    return () => {
      live = false;
    };
  }, [authed, photo]);
  if (!photo || (authed && !token)) {
    return <>{fallback}</>;
  }
  const source = authed
    ? { uri: photo, headers: { Authorization: `Bearer ${token}` } }
    : { uri: photo };
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="imagebutton"
        accessibilityLabel={`See the photo of ${name} larger`}
        hitSlop={4}
      >
        <Image
          source={source}
          style={{ width: size, height: size, borderRadius: size / 2 }}
          accessibilityLabel={`Photo of ${name}`}
        />
      </Pressable>
      {open && (
        <Modal
          visible
          transparent
          animationType="fade"
          onRequestClose={() => setOpen(false)}
        >
          <KeyboardRoom>
            <Pressable
              style={styles.full}
              onPress={() => setOpen(false)}
              accessibilityLabel="Close photo"
            >
              <Image
                source={source}
                style={styles.big}
                resizeMode="contain"
                accessibilityLabel={`Photo of ${name}`}
              />
              <AppText color={colors.white} weight={700} size={15}>
                {name}
              </AppText>
              <View style={styles.close}>
                <Icon name="close" size={22} color={colors.white} />
              </View>
            </Pressable>
          </KeyboardRoom>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  full: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  big: { width: '100%', height: '75%' },
  close: { position: 'absolute', top: 48, right: 20, padding: 8 },
});
