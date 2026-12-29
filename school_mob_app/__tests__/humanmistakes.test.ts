import { AxiosError } from 'axios';
import { apiErrorMessage } from '../src/core/network/apiClient';
import { amountOf } from '../src/features/accounts/model';
import { check, checkPerson, emptyChild, emptyInquiry, emptyPerson, toInput } from '../src/features/inquiries/model';
import { check as checkStaff, emptyStaff } from '../src/features/staff/add/model';
import { check as checkTeacher, emptyTeacher } from '../src/features/teachers/add/model';

// The same slips the server and the website handle (QA 2026-12-11).
describe('typing slips', () => {
  it('takes amounts with paise', () => {
    for (const text of ['0.29', '1.15', '8.2', '19.99']) {
      expect(amountOf(text)).toBe(Number(text));
    }
    expect(amountOf('10.005')).toBeNull();
  });

  it('takes a mobile written with spaces or +91, and sends the 10 digits', () => {
    for (const mobile of ['98765 43210', '+91 98765 43210', '098765-43210']) {
      const values = { ...emptyInquiry(), parentName: 'Ravi', childName: 'Anu', mobile };
      expect(check(values).mobile).toBeUndefined();
      expect(toInput(values).mobile).toBe('9876543210');
      expect(checkPerson({ ...emptyPerson(), name: 'Ravi', mobile }).mobile).toBeUndefined();
    }
  });

  it('refuses a name with digits or emoji', () => {
    for (const name of ['Ria123', '12345', 'Ria 😀']) {
      expect(checkTeacher({ ...emptyTeacher(), name }, undefined).name).toContain('only letters');
      expect(checkStaff({ ...emptyStaff(), name }).name).toContain('only letters');
      expect(checkPerson({ ...emptyPerson(), name, mobile: '9876543210' }).name).toContain('only letters');
      expect(check({ ...emptyInquiry(), parentName: name, children: [{ ...emptyChild(), name }], mobile: '9876543210' })['children.0.name']).toContain('only letters');
    }
  });
});

describe('the reason the server gave', () => {
  const refused = (message: string, details?: unknown) =>
    new AxiosError('x', '400', undefined, undefined, {
      data: { success: false, message, details },
      status: 400,
    } as never);

  it('is said instead of "Invalid request data"', () => {
    expect(
      apiErrorMessage(refused('Invalid request data', [{ path: 'endDate', message: 'One entry is up to 90 days. Check the last day.' }])),
    ).toBe('One entry is up to 90 days. Check the last day.');
  });

  it('keeps the message when the server has its own words', () => {
    expect(apiErrorMessage(refused('This leave is already answered.'))).toBe('This leave is already answered.');
    expect(apiErrorMessage(refused('Invalid request data'))).toBe('Invalid request data');
  });
});
