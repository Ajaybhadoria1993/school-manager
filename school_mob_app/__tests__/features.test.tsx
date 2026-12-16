/** The super admin's feature switches in the app (docs/feature-switches.md). */
import { pageOff } from '@/core/features/features';

describe('feature switches', () => {
  it('turn off the pages of a feature and no other', () => {
    expect(pageOff('Student fees', ['fees'])).toBe(true);
    expect(pageOff('Live tracking', ['busTracking'])).toBe(true);
    expect(pageOff('Vehicles', ['busTracking'])).toBe(false);
    expect(pageOff('Students', ['fees', 'chat'])).toBe(false);
  });
});
