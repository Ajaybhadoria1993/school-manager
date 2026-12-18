/**
 * Marking oneself present on the phone without mistakes (2026-12-08, owner: "I am present galti se bhi dal sakta hai; leave par ho to message
 * aur checkbox; normal mein bhi are you sure; galti se ho jaye to reason ke saath hatane ka option, 30 min tak; QR wale school mein ek click
 * par scanner khule").
 */
import React from 'react';
import { Text, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationContext } from '@react-navigation/native';
import { authedApi } from '@/core/network/apiClient';
import { MyDayCard } from '@/features/home/ui/MyDayCard';
import { QrScanScreen } from '@/features/attendance/ui/QrScanScreen';
import type { MyDay } from '@/features/home/model';

const base: MyDay = {
  date: '2026-11-05',
  status: 'pending',
  checkedInTime: null,
  checkedOutTime: null,
  lateByMinutes: null,
  school: { start: '08:30', end: '14:20' },
  canCheckIn: true,
  why: null,
  onLeave: false,
  method: 'button',
  scanOut: true,
  undoUntil: null,
};
const present: MyDay = { ...base, status: 'present', checkedInTime: '08:10', lateByMinutes: 0, canCheckIn: false };

let day: MyDay = base;
let scanAnswer: { status: number; data: unknown } = { status: 200, data: {} };
const sent: { method: string; url: string; body: unknown }[] = [];
function serve() {
  authedApi.defaults.adapter = async config => {
    const method = String(config.method).toUpperCase();
    const body = config.data ? JSON.parse(String(config.data)) : undefined;
    sent.push({ method, url: String(config.url), body });
    const ok = (data: unknown, status = 200) => ({ status, statusText: '', headers: {}, config, data: { success: status < 400, data, message: (data as { message?: string })?.message, code: (data as { code?: string })?.code } });
    if (config.url === '/attendance/qr/scan') {
      if (scanAnswer.status >= 400) {
        return Promise.reject(Object.assign(new Error('refused'), { isAxiosError: true, response: ok(scanAnswer.data, scanAnswer.status), config }));
      }
      return ok(scanAnswer.data);
    }
    if (method === 'POST' && String(config.url).endsWith('/present')) {
      day = { ...present, onLeave: day.onLeave, undoUntil: '2026-11-05T03:10:00.000Z' };
      return ok(day, 201);
    }
    if (method === 'POST' && String(config.url).endsWith('/undo')) {
      day = base;
      return ok(day);
    }
    return ok(day);
  };
}

let client: QueryClient;
let tree: ReactTestRenderer.ReactTestRenderer;
const navigate = jest.fn();

const settle = async () => {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
  }
};
const words = () =>
  tree.root
    .findAllByType(Text)
    .map(node => [node.props.children].flat().join(''))
    .join('\n');
const target = (label: string) =>
  tree.root.findAll(n => (n.props.accessibilityLabel === label || n.props.title === label) && typeof n.props.onPress === 'function').at(0);
const press = async (label: string) => {
  const node = target(label);
  if (!node) {
    throw new Error(`no "${label}"`);
  }
  await act(async () => node.props.onPress());
  await settle();
};
const posts = (end: string) => sent.filter(c => c.method === 'POST' && c.url.endsWith(end));

async function mount(element: React.ReactElement) {
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <NavigationContext.Provider value={{ navigate } as never}>{element}</NavigationContext.Provider>
      </QueryClientProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  sent.length = 0;
  navigate.mockReset();
  day = base;
  serve();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('I am present, with the button', () => {
  it('asks first; the window marks only after the tick', async () => {
    await mount(<MyDayCard who="teacher" />);
    await press('I am present');
    expect(words()).toContain('Are you sure?');
    const windowButton = () => tree.root.findAll(n => n.props.title === 'I am present' && n.props.disabled !== undefined).at(-1)!;
    expect(windowButton().props.disabled).toBe(true);
    await press('I am at school now');
    expect(windowButton().props.disabled).toBe(false);
    await act(async () => windowButton().props.onPress());
    await settle();
    expect(posts('/attendance/teachers/me/present')).toHaveLength(1);
    expect(posts('/attendance/teachers/me/present')[0].body).toEqual({});
    expect(words()).toContain('Present · 8:10 AM');
  });

  it('on a day of leave the window says so and needs the second tick; the mark says they came anyway', async () => {
    day = { ...base, status: 'leave', why: 'On approved leave', onLeave: true };
    await mount(<MyDayCard who="staff" />);
    await press('I am present');
    expect(words()).toContain('You are on leave today.');
    await press('I am at school now');
    const windowButton = tree.root.findAll(n => n.props.title === 'I am present' && n.props.disabled !== undefined).at(-1)!;
    expect(windowButton.props.disabled).toBe(true);
    await press('I came to school even though I am on leave');
    await act(async () => tree.root.findAll(n => n.props.title === 'I am present' && n.props.disabled === false).at(-1)!.props.onPress());
    await settle();
    expect(posts('/attendance/staff/me/present')[0].body).toEqual({ evenOnLeave: true });
  });

  it('a mark made by mistake is taken back with why and a tick, for 30 minutes', async () => {
    day = { ...present, undoUntil: '2026-11-05T03:10:00.000Z' };
    await mount(<MyDayCard who="teacher" />);
    await press('Marked by mistake? Until 8:40 AM');
    expect(words()).toContain('You were marked present at 8:10 AM. You can take it back until 8:40 AM.');
    const takeBack = () => tree.root.findAll(n => n.props.title === 'Take back').at(-1)!;
    await act(async () => tree.root.findByType(TextInput).props.onChangeText('Pressed at home'));
    expect(takeBack().props.disabled).toBe(true);
    await press('I marked present by mistake');
    await act(async () => takeBack().props.onPress());
    await settle();
    expect(posts('/attendance/teachers/me/undo')[0].body).toEqual({ reason: 'Pressed at home' });
    expect(words()).toContain('Not marked yet');
  });

  it('after 30 minutes there is no way to take it back', async () => {
    day = present;
    await mount(<MyDayCard who="teacher" />);
    expect(words()).toContain('Present · 8:10 AM');
    expect(target('Marked by mistake? Until 8:40 AM')).toBeUndefined();
  });
});

describe('a school that marks by its QR', () => {
  it('has no I am present: one tap on Scan opens the scanner', async () => {
    day = { ...base, method: 'qr' };
    await mount(<MyDayCard who="teacher" />);
    expect(target('I am present')).toBeUndefined();
    await press('Scan QR code');
    expect(navigate).toHaveBeenCalledWith('QrScan');
    expect(posts('/present')).toHaveLength(0);
  });

  it('on a day of leave the ticks come first, then the scanner', async () => {
    day = { ...base, status: 'leave', method: 'qr', onLeave: true };
    await mount(<MyDayCard who="teacher" />);
    await press('Scan QR code');
    expect(navigate).not.toHaveBeenCalled();
    await press('I am at school now');
    await press('I came to school even though I am on leave');
    await press('Open scanner');
    expect(navigate).toHaveBeenCalledWith('QrScan');
  });

  it('once in, a scan on the way out is one tap too', async () => {
    day = { ...present, method: 'qr' };
    await mount(<MyDayCard who="teacher" />);
    await press('Scan when leaving');
    expect(navigate).toHaveBeenCalledWith('QrScan');
  });
});

describe('the scanner', () => {
  // 2026-12-17, owner: the box made the phone have to be held far from the QR ("koi shape na rahe, camera open ho aur direct scan"). The camera
  // library only reads a code that lies wholly inside its frame when showFrame is on, so there must be no frame: a QR anywhere in the view reads.
  it('has no scan box, so a QR anywhere in the camera view is read', async () => {
    await mount(<QrScanScreen onBack={() => {}} />);
    const camera = tree.root.findAll(n => n.props.testID === 'qr-camera').at(0);
    if (!camera) {
      throw new Error('no camera');
    }
    expect(camera.props.scanBarcode).toBe(true);
    expect(camera.props.allowedBarcodeTypes).toEqual(['qr']);
    expect(camera.props.showFrame).toBeFalsy();
  });

  const read = async (code: string) => {
    const camera = tree.root.findAll(n => n.props.testID === 'qr-camera').at(0);
    if (!camera) {
      throw new Error('no camera');
    }
    await act(async () => camera.props.onReadCode({ nativeEvent: { codeStringValue: code } }));
    await settle();
  };

  it('sends the first code it reads once, and says the time', async () => {
    scanAnswer = { status: 200, data: { action: 'in', date: '2026-11-05', time: '08:10', lateByMinutes: 0, name: 'Meena', schoolName: 'Sunrise Public School', branchName: null } };
    await mount(<QrScanScreen onBack={() => {}} />);
    await read('educentrex-attendance:abc');
    expect(posts('/attendance/qr/scan')).toEqual([{ method: 'POST', url: '/attendance/qr/scan', body: { code: 'educentrex-attendance:abc' } }]);
    expect(words()).toContain('Present at 8:10 AM');
    expect(words()).toContain('On time.');
    expect(tree.root.findAll(n => n.props.testID === 'qr-camera')).toHaveLength(0);
  });

  it('leaving says when', async () => {
    scanAnswer = { status: 200, data: { action: 'out', date: '2026-11-05', time: '14:30', lateByMinutes: 0, name: 'Meena', schoolName: 'Sunrise Public School', branchName: null } };
    await mount(<QrScanScreen onBack={() => {}} />);
    await read('educentrex-attendance:abc');
    expect(words()).toContain('Left at 2:30 PM');
  });

  it("another school's code is refused with the server's words, and Scan again opens the camera", async () => {
    scanAnswer = { status: 404, data: { message: "This is not your school's attendance QR code.", code: 'QR_NOT_YOURS' } };
    await mount(<QrScanScreen onBack={() => {}} />);
    await read('something-else');
    expect(words()).toContain('Not marked');
    expect(words()).toContain("This is not your school's attendance QR code.");
    await press('Scan again');
    expect(tree.root.findAll(n => n.props.testID === 'qr-camera').length).toBeGreaterThan(0);
  });
});

describe('leaving before school ends (2026-12-18)', () => {
  it('asks why, then sends the answer with the same code', async () => {
    scanAnswer = { status: 409, data: { message: 'School ends at 2:20 PM. Say why you are leaving early.', code: 'EARLY_REASON_NEEDED' } };
    await mount(<QrScanScreen onBack={() => {}} />);
    const camera = tree.root.findAll(n => n.props.testID === 'qr-camera').at(0)!;
    await act(async () => camera.props.onReadCode({ nativeEvent: { codeStringValue: 'educentrex-attendance:abc' } }));
    await settle();
    expect(words()).toContain('School ends at 2:20 PM. Say why you are leaving early.');
    expect(words()).not.toContain('Not marked');

    await press('Half day');
    await press('Submit');
    expect(posts('/attendance/qr/scan')).toHaveLength(1);
    expect(words()).toContain('Tick that you have told the management team');

    scanAnswer = { status: 200, data: { action: 'out', date: '2026-11-05', time: '11:00', lateByMinutes: 0, name: 'Meena', schoolName: 'Sunrise Public School', branchName: null } };
    await press('I have told the management team');
    await press('Submit');
    expect(posts('/attendance/qr/scan').at(-1)?.body).toEqual({ code: 'educentrex-attendance:abc', early: { halfDay: true, reason: '', told: true } });
    expect(words()).toContain('Left at 11:00 AM');
  });
});
