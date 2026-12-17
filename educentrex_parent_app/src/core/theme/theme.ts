/**
 * The look of the app. Drawn in Figma as "App v2 - Admin, Teacher, Staff" (blue), then made purple on 2026-12-17 (owner: the staff app is blue
 * and this one was blue too, so the two were mixed up): everything that is this app's own colour is purple, the staff app stays blue.
 */
import type { TextStyle, ViewStyle } from 'react-native';

export const colors = {
  /** The deep purple of the bar, headings and dark text on white (the name stays from the blue look). */
  navy: '#4c1d95',
  ink: '#1e1038',
  muted: '#6b6485',
  orange: '#f7941d',
  onHeader: '#e4d9ff',
  link: '#6d28d9',
  page: '#f4f0fd',
  white: '#ffffff',
  border: '#e3dcf3',
  chevron: '#a39bbd',
  danger: '#b91c1c',
  /** Solid: a see-through card shows the header's edge through itself on Android. */
  glass: '#fdfcff',
  glassBorder: 'rgba(255,255,255,0.95)',
} as const;

export type Tone =
  /** This app's own colour: purple. */
  | 'brand'
  | 'green'
  | 'amber'
  | 'sky'
  | 'red'
  /** A category colour (leave, special day), kept well apart from the purple. */
  | 'pink'
  | 'grey';

/** [text and icon, soft background]. */
export const tones: Record<Tone, readonly [string, string]> = {
  brand: ['#6d28d9', '#efe8ff'],
  green: ['#047857', '#e2f8ee'],
  amber: ['#a24c08', '#fff0d6'],
  sky: ['#0369a1', '#e0f3fd'],
  red: ['#b91c1c', '#fde8e8'],
  pink: ['#be185d', '#fde7f1'],
  grey: ['#475569', '#eef1f6'],
};

export const gradients = {
  header: [
    { offset: 0, color: '#24094f' },
    { offset: 0.55, color: '#4c1d95' },
    { offset: 1, color: '#7c4ddb' },
  ],
  button: [
    { offset: 0, color: '#8b5cf6' },
    { offset: 1, color: '#5b21b6' },
  ],
} as const;

export type FontWeight = 400 | 500 | 600 | 700 | 800;

/** Outfit is bundled one file per weight (assets/fonts). */
export const font = (weight: FontWeight): TextStyle => ({
  fontFamily: `Outfit-${weight}`,
});

export const shadows = {
  card: { boxShadow: '0px 8px 22px rgba(60,30,120,0.09)' },
  button: { boxShadow: '0px 8px 18px rgba(109,40,217,0.35)' },
  bar: { boxShadow: '0px -6px 20px rgba(46,16,101,0.22)' },
  barItem: { boxShadow: '0px 8px 16px rgba(46,16,101,0.35)' },
  logo: { boxShadow: '0px 14px 30px rgba(20,6,48,0.35)' },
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
