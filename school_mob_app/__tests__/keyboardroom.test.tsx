/**
 * A window (Modal) is its own Android window: the keyboard does not resize it, so it covered the box being written in (2026-12-10, the owner
 * with a photo of the Syllabus window: "sab keyboard ke peeche chala jata h"). Every window with a text box keeps that room free.
 */
import React from 'react';
import { Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { UndoPresentWindow } from '@/features/home/ui/PresentWindows';
import type { MyDay } from '@/features/home/model';
import { LeaveWindow } from '@/features/myclass/ui/LeaveWindow';
import { RequestWindow } from '@/features/requests/ui/LockedActions';
import { ChoiceField } from '@/shared/ui/forms';
import { SheetWindow } from '@/shared/ui/SheetWindow';

type Listener = (event?: unknown) => void;
const listeners: Record<string, Set<Listener>> = {};
const emit = (name: string, event?: unknown) =>
  act(() => {
    listeners[name]?.forEach(listener => listener(event));
  });
const showKeyboard = (height: number) =>
  emit('keyboardDidShow', { endCoordinates: { height } });

let tree: ReactTestRenderer.ReactTestRenderer;
const client = new QueryClient();

beforeEach(() => {
  Object.keys(listeners).forEach(name => delete listeners[name]);
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((
    name: string,
    listener: Listener,
  ) => {
    (listeners[name] ??= new Set()).add(listener);
    return { remove: () => listeners[name].delete(listener) };
  }) as never);
});

afterEach(() => {
  act(() => tree.unmount());
  client.clear();
  jest.restoreAllMocks();
});

const render = (element: React.ReactElement) =>
  act(() => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>{element}</QueryClientProvider>,
    );
  });

/** The space kept free under the window for the keyboard. */
const room = () => {
  const [view] = tree.root.findAll(
    n => n.type === View && n.props.testID === 'keyboard-room',
  );
  if (!view) throw new Error('This window keeps no room for the keyboard');
  return StyleSheet.flatten(view.props.style).paddingBottom;
};

const nothing = () => {};

const windows: [string, React.ReactElement][] = [
  [
    'the window from the bottom (Syllabus, topics)',
    <SheetWindow title="Syllabus" onClose={nothing}>
      <TextInput />
    </SheetWindow>,
  ],
  [
    'writing down a leave',
    <LeaveWindow
      student="Asha"
      studentId="s1"
      date="2026-12-10"
      today="2026-12-10"
      onClose={nothing}
      onSaved={nothing}
    />,
  ],
  [
    'a request to the admin',
    <RequestWindow
      target={{ kind: 'subject_target', id: 't1' } as never}
      label="Target"
      onClose={nothing}
    />,
  ],
  [
    'taking back a present',
    <UndoPresentWindow
      day={{} as MyDay}
      busy={false}
      onClose={nothing}
      onConfirm={nothing}
    />,
  ],
];

describe('a window with a text box and the keyboard', () => {
  it.each(windows)('%s moves up above it, and back down', (_name, element) => {
    render(element);
    expect(room()).toBe(0);
    showKeyboard(320);
    expect(room()).toBe(320);
    emit('keyboardDidHide');
    expect(room()).toBe(0);
  });

  it('the search of a long list moves up above it', () => {
    const options = Array.from({ length: 13 }, (_, i) => ({
      id: String(i),
      label: `Class ${i}`,
    }));
    render(
      <ChoiceField label="Class" value="" options={options} onChange={nothing} />,
    );
    const [box] = tree.root.findAll(
      n =>
        n.props.accessibilityLabel === 'Class' &&
        typeof n.props.onPress === 'function',
    );
    act(() => box.props.onPress());
    expect(tree.root.findAllByType(Text).length).toBeGreaterThan(0);
    showKeyboard(320);
    expect(room()).toBe(320);
  });
});

describe('no window is left out', () => {
  // The keyboard for the ones with a box, Android's Back / Home / Recents for all of them.
  it('every Modal uses KeyboardRoom', () => {
    const fs = require('fs');
    const path = require('path');
    const src = path.join(__dirname, '..', 'src');
    const left = (fs.readdirSync(src, { recursive: true }) as string[])
      .filter(file => file.endsWith('.tsx'))
      .filter(file => {
        const code: string = fs.readFileSync(path.join(src, file), 'utf8');
        return /<Modal\b/.test(code) && !code.includes('<KeyboardRoom');
      });
    expect(left).toEqual([]);
  });
});
