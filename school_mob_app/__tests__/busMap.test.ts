import { busMapPage, MAPS_FAILED } from '@/features/personbus/busMapPage';

describe('the bus map page (Google Maps only)', () => {
  it('loads the Maps script with the key, tells the app when it fails, and can move the bus', () => {
    const html = busMapPage(22.7, 75.8, 'AIza key&x', 'MY_MAP');
    expect(html).toContain('maps.googleapis.com/maps/api/js?key=AIza%20key%26x');
    expect(html).toContain('"MY_MAP"');
    expect(html).toContain('gm_authFailure');
    expect(html).toContain(`'${MAPS_FAILED}'`);
    expect(html).toContain('function move(lat, lng)');
  });

  it('uses no other map', () => {
    const html = busMapPage(22.7, 75.8, 'k');
    expect(html).not.toContain('openstreetmap');
    expect(html).not.toContain('leaflet');
  });

  it('writes only numbers where the position goes', () => {
    const html = busMapPage(Number.NaN, Number.POSITIVE_INFINITY, 'k');
    expect(html).toContain('{lat: 0, lng: 0}');
  });

  it('cannot be broken out of by the map id', () => {
    const html = busMapPage(1, 2, 'k', '</script><b>');
    expect(html).not.toContain('</script><b>');
  });
});
