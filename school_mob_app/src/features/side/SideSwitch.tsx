/** In the home header: which board, medium or branch is open, and the way to another (the web's BranchSwitcher and MediumSwitcher). */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors } from '@/core/theme/theme';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import { SheetWindow } from '@/shared/ui/SheetWindow';
import { sideName } from './sides';
import { useSides } from './useSides';

export function SideSwitch() {
  const all = useSides();
  const [asking, setAsking] = useState(false);
  if (!all) {
    return null;
  }
  const { sides, open, choose } = all;
  const name = sideName(open, sides);
  return (
    <>
      <Pressable
        onPress={() => setAsking(true)}
        accessibilityRole="button"
        accessibilityLabel={`${name}, switch`}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <Icon name="school" size={18} color={colors.white} />
        <AppText size={13.5} weight={600} color={colors.white} style={styles.flex}>
          {name}
        </AppText>
        <View style={styles.pill}>
          <Icon name="swap" size={14} color={colors.navy} />
          <AppText size={12} weight={700} color={colors.navy}>
            Switch
          </AppText>
        </View>
      </Pressable>
      {asking ? (
        <SheetWindow title="Switch to" onClose={() => setAsking(false)}>
          {sides.map(side => {
            const on = side.id === open.id;
            return (
              <Pressable
                key={side.id}
                onPress={() => {
                  setAsking(false);
                  choose(side.id);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={({ pressed }) => [
                  styles.row,
                  on && styles.rowOn,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.flex}>
                  <AppText size={14.5} weight={700}>
                    {sideName(side, sides)}
                  </AppText>
                  {side.branch?.address ? (
                    <AppText size={12} color={colors.muted}>
                      {side.branch.address}
                    </AppText>
                  ) : null}
                </View>
                {on ? <Icon name="check" size={20} color={colors.link} /> : null}
              </Pressable>
            );
          })}
        </SheetWindow>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 44,
    paddingLeft: 13,
    paddingRight: 7,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.30)',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.white,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowOn: { borderColor: colors.link, backgroundColor: '#e6eeff' },
  pressed: { opacity: 0.7 },
});
