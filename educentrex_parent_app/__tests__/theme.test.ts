/**
 * The parent app's own colour (2026-12-17, owner: "school app blue hai aur parent app bhi blue, confusion hoti hai, parent ko thoda purple theme do").
 * The staff app (school_mob_app) is blue, so everything that carries this app's colour must be purple, and no blue may be left behind by accident.
 */
import fs from 'fs';
import path from 'path';
import { colors, gradients, shadows, tones } from '@/core/theme/theme';

/** Hue 0-360, saturation 0-1 of a #rrggbb colour. */
function hsl(hex: string): { h: number; s: number } {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) {
    if (max === r) {
      h = ((g - b) / d) % 6;
    } else if (max === g) {
      h = (b - r) / d + 2;
    } else {
      h = (r - g) / d + 4;
    }
    h *= 60;
    if (h < 0) {
      h += 360;
    }
  }
  return { h, s };
}

const isPurple = (hex: string) => {
  const { h } = hsl(hex);
  return h >= 245 && h <= 290;
};
/** A clearly blue colour (the staff app's blue, and the sky of the old look), as opposed to purple. */
const isBlue = (hex: string) => {
  const { h, s } = hsl(hex);
  return s > 0.15 && h >= 195 && h < 245;
};

const SRC = path.join(__dirname, '..', 'src');
function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return sources(full);
    }
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

describe("the parent app's own purple look", () => {
  it('the brand colours are purple, not the staff app blue', () => {
    for (const key of ['navy', 'ink', 'muted', 'onHeader', 'link', 'page', 'border', 'chevron'] as const) {
      expect([key, isPurple(colors[key])]).toEqual([key, true]);
    }
  });

  it('the header and button gradients are purple', () => {
    for (const stop of [...gradients.header, ...gradients.button]) {
      expect([stop.color, isPurple(stop.color)]).toEqual([stop.color, true]);
    }
  });

  it("the app's main tone is purple, and the other tones stay apart from it", () => {
    expect(isPurple(tones.brand[0])).toBe(true);
    expect(isPurple(tones.brand[1])).toBe(true);
    // The pink category colour (Leave, Special day...) must not be mistaken for the main purple.
    const brand = hsl(tones.brand[0]).h;
    const pink = hsl(tones.pink[0]).h;
    expect(Math.abs(brand - pink)).toBeGreaterThan(40);
  });

  it('the shadows carry the purple, not blue', () => {
    for (const key of ['button', 'bar', 'barItem', 'card'] as const) {
      const rgb = String(shadows[key].boxShadow).match(/rgba\((\d+),(\d+),(\d+)/);
      expect(rgb).not.toBeNull();
      const hex = '#' + [1, 2, 3].map(i => Number(rgb![i]).toString(16).padStart(2, '0')).join('');
      expect([key, isBlue(hex)]).toEqual([key, false]);
    }
  });

  it('no screen or shared component keeps a blue colour of its own', () => {
    const found: string[] = [];
    for (const file of sources(SRC)) {
      if (file.endsWith(path.join('core', 'theme', 'theme.ts'))) {
        continue;
      }
      const text = fs.readFileSync(file, 'utf8');
      for (const m of text.matchAll(/#[0-9a-fA-F]{6}\b/g)) {
        if (isBlue(m[0])) {
          found.push(`${path.relative(SRC, file)} ${m[0]}`);
        }
      }
    }
    expect(found).toEqual([]);
  });

  it('the splash screen colour that shows while the app opens is purple', () => {
    const xml = fs.readFileSync(path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res', 'values', 'colors.xml'), 'utf8');
    const splash = xml.match(/name="splash_background">(#[0-9a-fA-F]{6})</);
    expect(splash).not.toBeNull();
    expect(isPurple(splash![1])).toBe(true);
  });
});
