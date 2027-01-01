/** Marks given, Not given, Absent: how many of each, and pressed, only those (a class teacher's result pages). */
import React from 'react';
import type { Tone } from '@/core/theme/theme';
import { FilterCards } from '@/shared/ui/FilterCards';
import type { MarkState } from '../subjectResult';

export const MARK_TONE: Record<MarkState, Tone> = {
  given: 'green',
  left: 'amber',
  absent: 'red',
};

const CARDS: { id: MarkState; name: string }[] = [
  { id: 'given', name: 'Marks given' },
  { id: 'left', name: 'Not given' },
  { id: 'absent', name: 'Absent' },
];

export function MarkCards({
  of,
  value,
  onChange,
}: {
  of: readonly { state: MarkState }[];
  value: MarkState | null;
  onChange: (state: MarkState | null) => void;
}) {
  return (
    <FilterCards
      items={CARDS.map(card => ({
        ...card,
        tone: MARK_TONE[card.id],
        count: of.filter(x => x.state === card.id).length,
      }))}
      value={value}
      onChange={onChange}
    />
  );
}
