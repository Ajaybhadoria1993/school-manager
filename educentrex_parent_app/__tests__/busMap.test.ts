import {
  busMapPage,
  MAPS_FAILED,
  providerOf,
} from '@/features/bus/busMapPage';

describe('which map the bus screen draws', () => {
  it('uses Google with a key that Google has not refused', () => {
    expect(providerOf('AIza-key', false)).toBe('google');
  });

  it('uses OpenStreetMap with no key, or after Google refused it', () => {
    expect(providerOf('', false)).toBe('osm');
    expect(providerOf('   ', false)).toBe('osm');
    expect(providerOf('AIza-key', true)).toBe('osm');
  });
});

describe('the map page', () => {
  it('Google page loads the Maps script with the key, tells the app when it fails, and can move the bus', () => {
    const html = busMapPage('google', 22.7, 75.8, 'AIza key&x', 'MY_MAP');
    expect(html).toContain('maps.googleapis.com/maps/api/js?key=AIza%20key%26x');
    expect(html).toContain('"MY_MAP"');
    expect(html).toContain('gm_authFailure');
    expect(html).toContain(`'${MAPS_FAILED}'`);
    expect(html).toContain('function move(lat, lng)');
    expect(html).not.toContain('tile.openstreetmap.org');
  });

  it('OpenStreetMap page needs no key and can move the bus', () => {
    const html = busMapPage('osm', 22.7, 75.8);
    expect(html).toContain('tile.openstreetmap.org');
    expect(html).toContain('function move(lat, lng)');
    expect(html).not.toContain('googleapis');
  });

  it('writes only numbers where the position goes', () => {
    const html = busMapPage('osm', Number.NaN, Number.POSITIVE_INFINITY);
    expect(html).toContain('setView([0, 0], 15)');
  });

  it('cannot be broken out of by the map id', () => {
    const html = busMapPage('google', 1, 2, 'k', '</script><b>');
    expect(html).not.toContain('</script><b>');
  });
});
