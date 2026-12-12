/**
 * The cards of amounts and counts (2026-12-12, owner's picture): an icon, what it is, the figure in full, how it moved, and a wide card
 * at the end with its pill ("In Balance").
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { periodOf, versusWords } from '@/core/utils/dateRange';
import { fullAmount, Stats } from '@/shared/ui/kit';

const TODAY = '2026-12-16';
let tree: ReactTestRenderer.ReactTestRenderer;
const show = async (node: React.ReactElement) => {
  await act(async () => {
    tree = ReactTestRenderer.create(node);
  });
};
const words = () => tree.root.findAllByType(Text).map(n => [n.props.children].flat(3).join('')).join('\n');
const card = (label: string) => tree.root.findAll(n => typeof n.type === 'string' && String(n.props.accessibilityLabel ?? '').startsWith(`${label}:`))[0];
const widthOf = (label: string) => StyleSheet.flatten(card(label).props.style).width;

describe('the cards of figures', () => {
  it('writes an amount in full, and leaves counts and words as they are', () => {
    expect(fullAmount('₹9,101')).toBe('₹9,101.00');
    expect(fullAmount('-₹4,750')).toBe('-₹4,750.00');
    expect(fullAmount('₹55,310.50')).toBe('₹55,310.50');
    expect(fullAmount(3)).toBe('3');
    expect(fullAmount('0 / 3')).toBe('0 / 3');
  });

  it('shows each figure with how it moved, and the odd last one across the whole line with its pill', async () => {
    await show(
      <Stats
        items={[
          { label: 'Fees collected', value: '₹55,310.50', change: { up: true, by: '12%', good: true, versus: 'vs last week' } },
          { label: 'Money spent', value: '₹9,101', change: { up: true, by: '5%', good: false, versus: 'vs last week' } },
          { label: 'Balance', value: '₹46,209.50', tone: 'green', icon: 'scale', pill: { text: 'In Balance', good: true } },
        ]}
      />,
    );
    const said = words();
    for (const w of ['Fees collected', '₹55,310.50', '↑ 12%', 'vs last week', '₹9,101.00', '↑ 5%', '₹46,209.50', 'In Balance']) {
      expect(said).toContain(w);
    }
    expect(widthOf('Balance')).toBe('100%');
    expect(widthOf('Money spent')).not.toBe('100%');
  });

  it('says what the days are compared with', () => {
    expect(versusWords(periodOf('day', TODAY), TODAY)).toBe('vs yesterday');
    expect(versusWords(periodOf('day', '2026-12-01'), TODAY)).toBe('vs day before');
    expect(versusWords(periodOf('week', TODAY), TODAY)).toBe('vs last week');
    expect(versusWords(periodOf('month', TODAY), TODAY)).toBe('vs last month');
    expect(versusWords(periodOf('year', TODAY), TODAY)).toBe('vs last year');
    expect(versusWords({ kind: 'custom', from: TODAY, to: TODAY }, TODAY)).toBe('vs previous period');
  });
});
