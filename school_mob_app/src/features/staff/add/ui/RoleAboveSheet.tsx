/**
 * The main admin is adding a post above their own (2026-12-20), as on the website: asked first. "Only add" does just that; "Add and change my
 * role" also sends the request for their own role to EduCentrex, with a reason.
 */
import React, { useState } from 'react';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { SheetWindow } from '@/shared/ui/SheetWindow';

export function RoleAboveSheet({
  adminPost,
  role,
  waiting,
  onAdd,
  onClose,
}: {
  adminPost: string;
  role: string;
  /** A request of theirs is already waiting. */
  waiting: boolean;
  /** `reason` given: also send the request for this role. */
  onAdd: (reason?: string) => void;
  onClose: () => void;
}) {
  const [changing, setChanging] = useState(false);
  const [reason, setReason] = useState('');
  return (
    <SheetWindow title={`${role} is above your role`} onClose={onClose}>
      <AppText size={13}>{`You are the ${adminPost}. You are adding ${/^[AEIOU]/.test(role) ? 'an' : 'a'} ${role}. Are you sure?`}</AppText>
      {changing ? (
        <>
          <AppText size={13}>{`Your role changes to ${role} after EduCentrex approves it.`}</AppText>
          <AppTextInput
            label="Reason"
            accessibilityLabel="Reason"
            value={reason}
            onChangeText={setReason}
            multiline
            maxLength={300}
          />
          <AppButton
            title="Add and send request"
            disabled={reason.trim().length < 3}
            onPress={() => onAdd(reason.trim())}
          />
        </>
      ) : (
        <>
          <AppButton title="Only add" onPress={() => onAdd()} />
          {!waiting && (
            <AppButton title="Add and change my role" ghost onPress={() => setChanging(true)} />
          )}
        </>
      )}
      <AppButton title="Cancel" ghost onPress={onClose} />
    </SheetWindow>
  );
}
