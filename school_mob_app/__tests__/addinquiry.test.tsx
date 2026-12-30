/** Add inquiry on the phone (2026-12-07, owner: "itne bhi inquiries daal sakta hu"): one saved, the next one at once, as many as come. */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { AddInquiryScreen } from '@/features/inquiries/ui/AddInquiryScreen';
import { check, emptyChild, emptyInquiry, toInput } from '@/features/inquiries/model';

let tree: ReactTestRenderer.ReactTestRenderer;
let client: QueryClient;
let posted: Record<string, unknown>[] = [];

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
const box = (label: string) =>
  tree.root.find(n => n.props.accessibilityLabel === label && typeof n.props.onChangeText === 'function');
const typeIn = async (label: string, text: string) => {
  await act(async () => box(label).props.onChangeText(text));
};
const press = async (label: string) => {
  const all = tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function');
  await act(async () => all[all.length - 1].props.onPress());
};

async function open() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <AddInquiryScreen onBack={jest.fn()} />
      </QueryClientProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  posted = [];
  authedApi.defaults.adapter = async config => {
    let data: unknown;
    if (String(config.method) === 'get') {
      data = { classes: [{ id: 'c1', name: 'Class 1', sections: [] }] };
    } else if (config.url === '/inquiries/family') {
      // The look-up of the number as it is typed (2026-12-30): it saves nothing.
      data = { children: [] };
    } else {
      const body = JSON.parse(String(config.data));
      posted.push(body);
      data = { id: `i${posted.length}`, number: `INQ-000${posted.length}`, childName: body.children[0].name };
    }
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data } };
  };
  useSession.setState({ user: { id: 'me', name: 'Priya', role: 'receptionist', tenantId: 's1' } as AuthUser });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('the rules', () => {
  it("needs the parent's name, a 10-digit mobile and each child's name", () => {
    expect(check(emptyInquiry(), '2026-12-07')).toEqual({
      parentName: "Write the parent's name",
      mobile: 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9',
      'children.0.name': "Write the child's name",
    });
  });

  it('refuses a follow-up day gone by', () => {
    const v = { ...emptyInquiry(), parentName: 'A', mobile: '9876543210', children: [{ ...emptyChild(), name: 'B' }], nextFollowUp: '2026-12-06' };
    expect(check(v, '2026-12-07')).toEqual({ nextFollowUp: 'The follow-up day cannot be before today' });
  });

  it('leaves empty boxes out of what is sent', () => {
    const v = { ...emptyInquiry(), parentName: ' Asha ', mobile: '9876543210', children: [{ ...emptyChild(), name: 'Ravi' }], email: 'A@B.IN' };
    expect(toInput(v)).toEqual({ parentName: 'Asha', mobile: '9876543210', children: [{ name: 'Ravi' }], email: 'a@b.in', source: 'walk_in' });
  });
});

describe('the screen', () => {
  it('takes a number pasted with +91, spaces or dashes, and no letters', async () => {
    await open();
    expect(box('Mobile number *').props.maxLength).toBe(16);
    await typeIn('Mobile number *', '+91 98a-765');
    expect(box('Mobile number *').props.value).toBe('+91 98-765');
  });

  it('saves one inquiry, then another, then another', async () => {
    await open();
    for (const [n, child] of ['Ravi', 'Meena', 'Kabir'].entries()) {
      if (n > 0) {
        await press('Add another inquiry');
        expect(box("Child's name *").props.value).toBe('');
      }
      await typeIn("Parent's name *", `Parent ${child}`);
      await typeIn('Mobile number *', `987654321${n}`);
      await typeIn("Child's name *", child);
      await press('Save inquiry');
      await settle();
      expect(words()).toContain(`Inquiry INQ-000${n + 1} is saved`);
    }
    expect(posted.map(p => (p.children as { name: string }[])[0].name)).toEqual(['Ravi', 'Meena', 'Kabir']);
  });
});
