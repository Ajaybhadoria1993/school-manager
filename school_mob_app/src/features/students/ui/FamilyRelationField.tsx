import React, { useState } from 'react';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { ChoiceField } from '@/shared/ui/forms';
import { FAMILY_RELATIONS } from '../admit/model';

const OTHER = 'Other';

/** How two children of one number are related: the common ones in the list, "Other" opens a box to type it. */
export function FamilyRelationField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
}) {
  const [other, setOther] = useState(!!value && !FAMILY_RELATIONS.includes(value));
  return (
    <>
      <ChoiceField
        label="Relation with them *"
        value={other ? OTHER : value}
        options={[...FAMILY_RELATIONS, OTHER].map(r => ({ id: r, label: r }))}
        error={other ? null : error}
        onChange={id => {
          setOther(id === OTHER);
          onChange(id === OTHER ? '' : id);
        }}
      />
      {other && (
        <AppTextInput
          label="Type the relation *"
          value={value}
          maxLength={40}
          error={error}
          onChangeText={onChange}
        />
      )}
    </>
  );
}
