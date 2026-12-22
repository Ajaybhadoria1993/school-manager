/** One of the school's own fields on Add teacher and Add staff: the box its kind takes. A needed one shows the star. */
import React from 'react';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { ChoiceField, DateField, ToggleRow } from '@/shared/ui/forms';
import type { CustomFieldDef } from '@/features/students/admit/model';

export function OwnFieldBox({
  field: f,
  value,
  error,
  onChange,
}: {
  field: CustomFieldDef;
  value: string | boolean | undefined;
  error: string | null;
  onChange: (value: string | boolean) => void;
}) {
  const label = f.mode === 'required' ? `${f.label} *` : f.label;
  if (f.type === 'yesNo') {
    return <ToggleRow label={f.label} value={value === true} onChange={onChange} />;
  }
  if (f.type === 'choice') {
    return (
      <ChoiceField
        label={label}
        value={String(value ?? '')}
        options={f.options.map(id => ({ id, label: id }))}
        clearable={f.mode !== 'required'}
        error={error}
        onChange={onChange}
      />
    );
  }
  if (f.type === 'date') {
    return (
      <DateField
        label={label}
        value={String(value ?? '')}
        error={error}
        onChange={onChange}
      />
    );
  }
  return (
    <AppTextInput
      label={label}
      value={String(value ?? '')}
      onChangeText={onChange}
      error={error}
      keyboardType={f.type === 'number' ? 'numeric' : 'default'}
      maxLength={200}
    />
  );
}
