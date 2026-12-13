/** The keyboard's Next key (2026-12-07): it goes to the box below on the screen, and text boxes of a page ask for Next. */
import React from 'react';
import { TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { boxAfter, FocusChain } from '@/shared/ui/focusChain';
import { AppTextInput } from '@/shared/ui/AppTextInput';

type Box = React.ComponentRef<typeof TextInput>;
const at = (x: number, y: number, shown = true) =>
  ({ measureInWindow: (cb: (...n: number[]) => void) => cb(x, y, shown ? 100 : 0, shown ? 40 : 0) } as unknown as Box);

describe('the box after', () => {
  it('is the next one down, whatever order the boxes joined in', async () => {
    const name = at(0, 100);
    const mobile = at(0, 180);
    const email = at(0, 260);
    expect(await boxAfter(name, [email, mobile, name])).toBe(mobile);
    expect(await boxAfter(mobile, [email, mobile, name])).toBe(email);
  });

  it('goes left to right on one line (day, month, year)', async () => {
    const day = at(0, 100);
    const month = at(70, 100);
    const year = at(140, 100);
    const below = at(0, 200);
    expect(await boxAfter(day, [below, year, month, day])).toBe(month);
    expect(await boxAfter(year, [below, year, month, day])).toBe(below);
  });

  it('is none after the last box, and skips a box not on the screen', async () => {
    const one = at(0, 100);
    const hidden = at(0, 150, false);
    expect(await boxAfter(one, [one, hidden])).toBeNull();
  });
});

it('a text box of a page asks for Next and keeps the keyboard open', async () => {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <FocusChain>
        <AppTextInput label="Name" value="" onChangeText={() => {}} />
        <AppTextInput label="Note" value="" multiline onChangeText={() => {}} />
      </FocusChain>,
    );
  });
  const [name, note] = tree.root.findAllByType(TextInput);
  expect(name.props.returnKeyType).toBe('next');
  expect(name.props.submitBehavior).toBe('submit');
  // A box of several lines keeps its Enter key.
  expect(note.props.returnKeyType).toBeUndefined();
  await act(async () => tree.unmount());
});
