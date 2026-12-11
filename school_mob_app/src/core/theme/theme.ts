/** The look of the app, as drawn in Figma ("App v2 - Admin, Teacher, Staff"). */
import type { TextStyle, ViewStyle } from 'react-native';

export const colors = {
  navy: '#0b2a6f',
  ink: '#0b1a3d',
  muted: '#5a6785',
  orange: '#f7941d',
  onHeader: '#c9d8ff',
  link: '#1d4ed8',
  page: '#eef3fc',
  white: '#ffffff',
  border: '#dbe3f3',
  chevron: '#94a0bc',
  danger: '#b91c1c',
  /** Solid: a see-through card shows the header's edge through itself on Android. */
  glass: '#fcfdff',
  glassBorder: 'rgba(255,255,255,0.95)',
} as const;

export type Tone =
  | 'blue'
  | 'green'
  | 'amber'
  | 'sky'
  | 'red'
  | 'violet'
  | 'grey';

/** [text and icon, soft background]. */
export const tones: Record<Tone, readonly [string, string]> = {
  blue: ['#1d4ed8', '#e6eeff'],
  green: ['#047857', '#e2f8ee'],
  amber: ['#a24c08', '#fff0d6'],
  sky: ['#0369a1', '#e0f3fd'],
  red: ['#b91c1c', '#fde8e8'],
  violet: ['#6d28d9', '#efe8ff'],
  grey: ['#475569', '#eef1f6'],
};

export const gradients = {
  header: [
    { offset: 0, color: '#071a4d' },
    { offset: 0.55, color: '#12358c' },
    { offset: 1, color: '#2c6ae0' },
  ],
  button: [
    { offset: 0, color: '#3b7bf6' },
    { offset: 1, color: '#1b46b4' },
  ],
} as const;

export type FontWeight = 400 | 500 | 600 | 700 | 800;

/** Outfit is bundled one file per weight (assets/fonts). */
export const font = (weight: FontWeight): TextStyle => ({
  fontFamily: `Outfit-${weight}`,
});

export const shadows = {
  card: { boxShadow: '0px 8px 22px rgba(23,52,112,0.09)' },
  button: { boxShadow: '0px 8px 18px rgba(37,99,235,0.35)' },
  bar: { boxShadow: '0px -6px 20px rgba(11,42,111,0.22)' },
  barItem: { boxShadow: '0px 8px 16px rgba(11,42,111,0.35)' },
  logo: { boxShadow: '0px 14px 30px rgba(4,14,48,0.35)' },
} satisfies Record<string, ViewStyle>;

export const glass: ViewStyle = {
  backgroundColor: colors.glass,
  borderWidth: 1,
  borderColor: colors.glassBorder,
  ...shadows.card,
};

export const layout = {
  side: 16,
  gap: 11,
  /** Header heights below the status bar. */
  homeHeader: 182,
  pageHeader: 136,
  /** Where the content starts, over the header's edge. */
  contentTop: 90,
  barHeight: 66,
  /** How far the open tab's circle stands above the bar. */
  barLift: 22,
} as const;
