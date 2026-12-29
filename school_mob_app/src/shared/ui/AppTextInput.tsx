import React, { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { colors, font } from '@/core/theme/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { useChainLink } from './focusChain';
import { WrongSpot } from './scrollTop';

interface Props extends TextInputProps {
  label: string;
  icon?: IconName;
  /** Hidden text with an eye to show it. */
  password?: boolean;
  error?: string | null;
}

export type TextInputRef = React.ComponentRef<typeof TextInput>;

export const AppTextInput = forwardRef<TextInputRef, Props>(
  ({ label, icon, password, error, style, ...rest }, ref) => {
    const own = useRef<TextInputRef>(null);
    useImperativeHandle(ref, () => own.current as TextInputRef);
    const link = useChainLink(own, rest.multiline);
    const [shown, setShown] = useState(false);
    const [focused, setFocused] = useState(false);
    return (
      <View style={styles.wrap}>
        <WrongSpot on={!!error} />
        <AppText size={12.5} weight={700}>
          {label}
        </AppText>
        <View
          style={[
            styles.box,
            focused && styles.focused,
            !!error && styles.wrong,
          ]}
        >
          {icon && <Icon name={icon} size={18} color={colors.muted} />}
          <TextInput
            ref={own}
            accessibilityLabel={label}
            placeholderTextColor={colors.chevron}
            secureTextEntry={password && !shown}
            autoCorrect={false}
            maxFontSizeMultiplier={1.3}
            {...link}
            {...rest}
            onFocus={e => {
              setFocused(true);
              rest.onFocus?.(e);
            }}
            onBlur={e => {
              setFocused(false);
              rest.onBlur?.(e);
            }}
            style={[styles.input, style]}
          />
          {password && (
            <Pressable
              onPress={() => setShown(v => !v)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={shown ? 'Hide password' : 'Show password'}
            >
              <Icon
                name="eye"
                size={18}
                color={shown ? colors.link : colors.muted}
              />
            </Pressable>
          )}
        </View>
        {error ? (
          <AppText size={12} weight={600} color={colors.danger}>
            {error}
          </AppText>
        ) : null}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  wrap: { gap: 5 },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  focused: { borderColor: '#3b7bf6' },
  wrong: { borderColor: colors.danger },
  input: {
    flex: 1,
    // The whole box is the text box, so a box scrolled up over the keyboard shows in full.
    alignSelf: 'stretch',
    ...font(400),
    fontSize: 14,
    color: colors.ink,
    paddingVertical: 8,
    paddingHorizontal: 0,
  },
});
