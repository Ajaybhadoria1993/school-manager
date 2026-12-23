/** Add student on the phone: the steps the school's rules make, what Next refuses, the one admission it sends, and the server's questions. */
import React from 'react';
import { Alert, Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { AdmitStudentScreen } from '@/features/students/admit/ui/AdmitStudentScreen';
import {
  check,
  classNumber,
  effectiveRules,
  emptyValues,
  stepsOf,
  afterParents,
  placementsOf,
  toAdmission,
} from '@/features/students/admit/model';

const settings = {
  fields: {
    category: 'optional',
    secondParent: 'optional',
    guardianOccupation: 'optional',
    addressArea: 'hidden',
    bloodGroup: 'optional',
    religion: 'optional',
    previousSchoolName: 'required',
    previousSchoolLastClass: 'hidden',
    previousSchoolTcNumber: 'hidden',
    previousSchoolTcDate: 'hidden',
    admissionDate: 'hidden',
  },
  customFields: [],
  steps: [{ key: 'more', name: 'More details' }],
  placements: [],
};
const structure = {
  classes: [{ id: 'c5', name: 'Class 5', sections: [{ id: 's5a', name: 'A' }] }],
};

const ROUTES = [
  { id: 'r1', name: 'Arera Colony to School', vehicle: 'BUS 1', stops: ['Arera Colony', 'Shahpura'] },
  { id: 'r2', name: 'Kolar Road to School', vehicle: null, stops: [] },
];
let routes: typeof ROUTES = [];
let tree: ReactTestRenderer.ReactTestRenderer;
let client: QueryClient;
let posted: { url: string; body: Record<string, unknown> }[] = [];
let refuse: { code: string; message: string; details: object[] } | null = null;
/** The form numbers other students have (number -> who), for the live check. */
let holders: Record<string, { name: string; admissionNumber: string; inactive: boolean }> = {};
const done = jest.fn();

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

const input = (label: string) =>
  tree.root.find(n => n.props.accessibilityLabel === label && typeof n.props.onChangeText === 'function');
const typeIn = async (label: string, text: string) => {
  await act(async () => input(label).props.onChangeText(text));
};
const press = async (label: string) => {
  const button = tree.root.find(
    n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function',
  );
  await act(async () => button.props.onPress());
};
/** Opens a choice box and picks one line of it. */
const pick = async (label: string, option: string) => {
  await press(label);
  const linesOf = () =>
    tree.root.findAll(
      n => n.props.accessibilityLabel === option && typeof n.props.onPress === 'function',
    );
  // A long list draws its first lines only: the search box finds the rest.
  if (linesOf().length === 0) {
    await typeIn(`Search ${label}`, option);
  }
  const lines = linesOf();
  await act(async () => lines[lines.length - 1].props.onPress());
};

async function open() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <AdmitStudentScreen onBack={jest.fn()} onDone={done} />
      </QueryClientProvider>,
    );
  });
  await settle();
}

async function fillPersonal() {
  await typeIn('First name *', 'Asha');
  await typeIn('Last name *', 'Verma');
  await pick('Gender *', 'Female');
  await typeIn('Date of birth * day', '14');
  await typeIn('Date of birth * month', '05');
  await typeIn('Date of birth * year', '2018');
  await typeIn('House and street *', '12 MG Road');
  await typeIn('City or village *', 'Bhopal');
  await pick('State *', 'Madhya Pradesh');
  await typeIn('PIN code *', '462001');
}

beforeEach(() => {
  routes = [];
  posted = [];
  refuse = null;
  holders = {};
  done.mockClear();
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    const method = String(config.method);
    let data: unknown = null;
    if (method === 'get') {
      data =
        url === '/students/capacity'
          ? { academicYear: { name: '2026-27' } }
          : url === '/academics/structure'
          ? structure
          : url === '/students/settings'
          ? settings
          : url === '/students/bus-choices'
          ? { items: routes }
          : null;
    } else {
      posted.push({ url, body: config.data ? JSON.parse(String(config.data)) : {} });
      if (url === '/students/guardians/lookup') {
        data = { guardian: null };
      } else if (url === '/students/form-number-check') {
        data = { taken: holders[(config.data ? JSON.parse(String(config.data)) : {}).number] ?? null };
      } else if (refuse) {
        const failure = refuse;
        throw Object.assign(new Error('refused'), {
          isAxiosError: true,
          config,
          response: { status: 409, data: { success: false, ...failure }, headers: {}, config },
        });
      } else {
        data = { id: 'st1', name: 'Asha Verma' };
      }
    }
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data } };
  };
  useSession.setState({ user: { id: 'me', name: 'Sunita', role: 'receptionist', tenantId: 's1' } as AuthUser });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
  jest.restoreAllMocks();
});

describe('the rules', () => {
  it('reads a class number and relaxes the previous school before Class 1', () => {
    expect(classNumber('Class 5')).toBe(5);
    expect(classNumber('XI Science')).toBe(11);
    expect(classNumber('Nursery')).toBeNull();
    // Nothing is fixed since 2026-12-22: the school's own choice is kept; a server that says nothing keeps them needed.
    expect(effectiveRules({ previousSchoolName: 'hidden' }, 'Class 5').previousSchoolName).toBe('hidden');
    expect(effectiveRules({ previousSchoolName: 'optional' }, 'Class 5').previousSchoolName).toBe('optional');
    expect(effectiveRules({}, 'Class 5').previousSchoolName).toBe('required');
    expect(effectiveRules({}, 'Nursery').previousSchoolName).toBe('optional');
  });

  it('needs only the first name and the class when the school leaves the rest optional (2026-12-22)', () => {
    const rules = effectiveRules(
      Object.fromEntries(
        ['lastName', 'gender', 'dateOfBirth', 'guardianName', 'guardianMobile', 'addressLine1', 'addressCity', 'addressState', 'addressPincode', 'previousSchoolName', 'category'].map(k => [k, 'optional']),
      ) as never,
      'Class 5',
    );
    const empty = emptyValues(rules);
    const only = { ...empty, firstName: 'Asha', classId: 'c5' };
    const wrong = check(only, { rules, custom: [], hasSections: false }) as Record<string, string>;
    expect(wrong).toEqual({});
    // The empty place for a parent is no parent: nothing is sent for it.
    const sent = toAdmission(only, { allowOverCapacity: false, confirmNotDuplicate: false }, []) as { guardians: unknown[]; gender?: string; dateOfBirth?: string };
    expect(sent.guardians).toEqual([]);
    expect(sent.gender).toBeUndefined();
    expect(sent.dateOfBirth).toBeUndefined();
    // A parent whose number is typed needs a name, and is the primary one though the empty first place was dropped.
    const typed = { ...only, guardians: [empty.guardians[0], { ...empty.guardians[0], key: 'g2', isPrimary: false, relation: 'Mother' as const, mobile: '9876500011' }] };
    expect((check(typed, { rules, custom: [], hasSections: false }) as Record<string, string>)['guardians.1.name']).toBeTruthy();
    const named = { ...typed, guardians: [typed.guardians[0], { ...typed.guardians[1], name: 'Sita Verma' }] };
    expect((toAdmission(named, { allowOverCapacity: false, confirmNotDuplicate: false }, []) as { guardians: { isPrimary: boolean; name: string }[] }).guardians).toMatchObject([
      { name: 'Sita Verma', isPrimary: true },
    ]);
  });

  it('shows More details only when the school asks something in it', () => {
    const base = { ...settings, fields: { ...settings.fields } } as never as Parameters<typeof placementsOf>[0];
    const defs = afterParents(base.steps);
    expect(stepsOf(base.fields, [], placementsOf(base, defs), defs).map(s => s.key)).toEqual(['personal', 'academic', 'parents', 'more']);
    const none: typeof base = { ...base, fields: { ...base.fields, religion: 'hidden' } };
    expect(stepsOf(none.fields, [], placementsOf(none, defs), defs).map(s => s.key)).toEqual(['personal', 'academic', 'parents']);
  });

  it('says what is missing in the server’s words, and sends a parent the school has by id', () => {
    const rules = effectiveRules(settings.fields as never, 'Class 5');
    const empty = emptyValues(rules);
    const wrong = check(empty, { rules, custom: [], hasSections: true });
    expect(wrong.firstName).toBe('Enter the first name');
    expect(wrong.gender).toBe('Choose the gender');
    expect(wrong['address.line1']).toBe('Enter the street address');
    expect(wrong['previousSchool.name']).toBe("Enter the previous school's name");
    expect(wrong['guardians.0.mobile']).toBe('Enter the mobile number');
    const kept = {
      ...empty,
      guardians: [{ ...empty.guardians[0], mobile: '9876500011', match: { id: 'g1', name: 'Ravi Verma', mobile: '9876500011', alternateMobile: null, email: null, occupation: null, children: [] } }],
    };
    expect(toAdmission(kept, { allowOverCapacity: false, confirmNotDuplicate: false }, []).guardians).toEqual([
      { relation: 'Father', isPrimary: true, mobile: '9876500011', guardianId: 'g1', updateDetails: false, name: 'Ravi Verma' },
    ]);
  });
});

describe('a number another student already has', () => {
  const match = { id: 'g1', name: 'Ravi Verma', mobile: '9876500011', alternateMobile: null, email: null, occupation: null, children: [{ name: 'Aman Verma' }] };

  it('is taken only for a relative, with the relation said', () => {
    const rules = effectiveRules(settings.fields as never, 'Class 5');
    const empty = emptyValues(rules);
    const said = (sibling?: boolean, familyRelation?: string) =>
      check({ ...empty, guardians: [{ ...empty.guardians[0], mobile: '9876500011', match, sibling, familyRelation }] }, { rules, custom: [], hasSections: true });
    expect(said()['guardians.0.mobile']).toBe('Say whether the two children are related');
    expect(said(false)['guardians.0.mobile']).toBe("This number is already Ravi Verma's, parent of Aman Verma. If they are not related, enter another number for the parent login");
    expect(said(true)['guardians.0.familyRelation']).toBe('Choose the relation');
    expect(said(true, 'Sister')['guardians.0.familyRelation']).toBeUndefined();
  });

  it("a relative's child keeps its own father: the typed name is sent for the shared number (2026-12-22)", () => {
    const rules = effectiveRules(settings.fields as never, 'Class 5');
    const empty = emptyValues(rules);
    const related = { ...empty, guardians: [{ ...empty.guardians[0], mobile: '9876500011', match, sibling: true, familyRelation: 'Brother', name: 'Mahesh Verma', occupation: 'Farmer' }] };
    expect(check(related, { rules, custom: [], hasSections: true })['guardians.0.name']).toBeUndefined();
    expect((toAdmission(related, { allowOverCapacity: false, confirmNotDuplicate: false }, []).guardians as unknown[])[0]).toMatchObject({
      guardianId: 'g1',
      updateDetails: false,
      name: 'Mahesh Verma',
      occupation: 'Farmer',
    });
    const emptied = { ...related, guardians: [{ ...related.guardians[0], name: '' }] };
    expect(check(emptied, { rules, custom: [], hasSections: true })['guardians.0.name']).toBeTruthy();
  });
});

describe('AdmitStudentScreen', () => {
  it('goes through the steps and sends one admission', async () => {
    await open();
    expect(words()).toContain('Academic year 2026-27');
    await fillPersonal();
    await press('Next');
    await pick('Class *', 'Class 5');
    await typeIn('School name *', 'Little Flower School');
    await press('Next');
    await pick('Relation *', 'Father');
    await typeIn('Mobile number *', '9876500011');
    await settle();
    await typeIn('Name *', 'Ravi Verma');
    await press('Next');
    expect(words()).toContain('Religion');
    await pick('Religion', 'Hindu');
    await press('Admit');
    await settle();
    const sent = posted.find(p => p.url === '/students')!;
    expect(sent.body).toMatchObject({
      firstName: 'Asha',
      lastName: 'Verma',
      gender: 'Female',
      dateOfBirth: '2018-05-14',
      classId: 'c5',
      sectionId: 's5a',
      religion: 'Hindu',
      address: { line1: '12 MG Road', city: 'Bhopal', state: 'Madhya Pradesh', pincode: '462001' },
      previousSchool: { name: 'Little Flower School' },
      guardians: [{ name: 'Ravi Verma', relation: 'Father', isPrimary: true, mobile: '9876500011' }],
      allowOverCapacity: false,
      confirmNotDuplicate: false,
    });
    expect(posted.map(p => p.url)).toContain('/students/guardians/lookup');
    expect(done).toHaveBeenCalledWith('st1');
  });

  it('School bus: no card where the school has no route; with routes, the route is chosen, its stops are shown, and the admission carries the route only', async () => {
    await open();
    await fillPersonal();
    await press('Next');
    expect(words()).not.toContain('School bus needed');
    await act(async () => tree.unmount());
    client.clear();

    routes = ROUTES;
    await open();
    await fillPersonal();
    await press('Next');
    await pick('Class *', 'Class 5');
    await typeIn('School name *', 'Little Flower School');
    expect(words()).toContain('School bus needed');
    expect(words()).not.toContain('Boarding stop');
    // Switched on and no route chosen: asked for, in the server's words.
    await act(async () =>
      tree.root.find(n => n.props.accessibilityLabel === 'School bus needed' && typeof n.props.onValueChange === 'function').props.onValueChange(true),
    );
    await press('Next');
    expect(words()).toContain('Choose the route');
    await pick('Route *', 'Arera Colony to School · BUS 1');
    expect(words()).toContain('1. Arera Colony');
    expect(words()).toContain('2. Shahpura');
    await press('Next');
    await pick('Relation *', 'Father');
    await typeIn('Mobile number *', '9876500011');
    await typeIn('Name *', 'Ravi Verma');
    await press('Next');
    await pick('Religion', 'Hindu');
    await press('Admit');
    await settle();
    const sent = posted.find(p => p.url === '/students')!;
    expect(sent.body.busRouteId).toBe('r1');
    expect(sent.body.busStop).toBeUndefined();
  });

  it('Next stays on the step and shows what is wrong', async () => {
    await open();
    await press('Next');
    const text = words();
    expect(text).toContain('Enter the first name');
    expect(text).toContain('Choose the gender');
    expect(text).toContain('Enter the street address');
    expect(posted).toEqual([]);
  });

  it('asks before adding a seat to a full section, then sends it again with the seat', async () => {
    await open();
    await fillPersonal();
    await press('Next');
    await pick('Class *', 'Class 5');
    await typeIn('School name *', 'Little Flower School');
    await press('Next');
    await pick('Relation *', 'Father');
    await typeIn('Mobile number *', '9876500011');
    await typeIn('Name *', 'Ravi Verma');
    await press('Next');
    refuse = { code: 'SECTION_FULL', message: 'Class 5 - A is full', details: [{ capacity: 40, enrolled: 40 }] };
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await press('Admit');
    await settle();
    expect(alert).toHaveBeenCalled();
    expect(alert.mock.calls[0][0]).toBe('No seat left');
    expect(done).not.toHaveBeenCalled();
    refuse = null;
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    await act(async () => buttons.find(b => b.text === 'Add a seat and admit')?.onPress?.());
    await settle();
    expect(posted.filter(p => p.url === '/students').at(-1)?.body.raiseSeatsTo).toBe(41);
    expect(done).toHaveBeenCalledWith('st1');
  });
});

describe('the form number of the office file', () => {
  const fields = settings.fields as Record<string, string>;
  beforeEach(() => {
    fields.formNumber = 'optional';
  });
  afterEach(() => {
    delete fields.formNumber;
  });

  async function toTheAcademicStep() {
    await open();
    await fillPersonal();
    await press('Next');
    await pick('Class *', 'Class 5');
    await typeIn('School name *', 'Little Flower School');
  }
  async function finishFromAcademic() {
    await press('Next');
    await pick('Relation *', 'Father');
    await typeIn('Mobile number *', '9876500011');
    await typeIn('Name *', 'Ravi Verma');
    await press('Next');
    await pick('Religion', 'Hindu');
    await press('Admit');
    await settle();
  }

  const waitForCheck = () =>
    act(async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 700));
    });
  const checks = () => posted.filter(p => p.url === '/students/form-number-check');

  it('warns while it is typed when another student has the number: one request, the number the person stopped on', async () => {
    holders = { '5': { name: 'Bina Rao', admissionNumber: 'ADM-2026-0003', inactive: false } };
    await toTheAcademicStep();
    await typeIn('Form number', '6');
    await typeIn('Form number', '65');
    await typeIn('Form number', '5');
    await waitForCheck();
    await settle();
    expect(checks()).toHaveLength(1);
    expect(checks()[0].body).toEqual({ number: '5' });
    expect(words()).toContain("Form number 5 is already Bina Rao's (ADM-2026-0003). Use another number");
    // Another number is free: the warning goes.
    await typeIn('Form number', '9');
    await waitForCheck();
    await settle();
    expect(words()).not.toContain('is already Bina Rao');
  });

  it('asks nothing for an empty box', async () => {
    await toTheAcademicStep();
    await waitForCheck();
    expect(checks()).toHaveLength(0);
  });

  it('is an optional box in Academic and what is typed goes with the admission', async () => {
    await toTheAcademicStep();
    expect(words()).toContain('Form number');
    await typeIn('Form number', '5');
    await finishFromAcademic();
    expect(posted.find(p => p.url === '/students')!.body).toMatchObject({ formNumber: '5' });
    expect(done).toHaveBeenCalledWith('st1');
  });

  it('can be left empty: nothing is sent for it', async () => {
    await toTheAcademicStep();
    await finishFromAcademic();
    expect(posted.find(p => p.url === '/students')!.body.formNumber).toBeUndefined();
  });

  it('a number that is another student’s is refused in the server’s words, under its box in Academic', async () => {
    await toTheAcademicStep();
    await typeIn('Form number', '5');
    await press('Next');
    await pick('Relation *', 'Father');
    await typeIn('Mobile number *', '9876500011');
    await typeIn('Name *', 'Ravi Verma');
    await press('Next');
    await pick('Religion', 'Hindu');
    const taken = "Form number 5 is already Bina Rao's (ADM-2026-0003). Use another number";
    refuse = { code: 'FORM_NUMBER_TAKEN', message: taken + '.', details: [{ path: 'formNumber', message: taken }] };
    await press('Admit');
    await settle();
    expect(words()).toContain(taken);
    expect(done).not.toHaveBeenCalled();
  });
});
