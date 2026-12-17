/** A student who came from a bulk upload with details missing: what the phone asks, and what it sends (the website's "Fill in"). */
import {
  boxesFor,
  checkFill,
  leftForWebsite,
  lackingParent,
  missingLabel,
  nothingToSend,
  requestsFor,
  type FillStudent,
} from '@/features/students/fillIn/model';

const student = (over: Partial<FillStudent> = {}): FillStudent => ({
  id: 's1',
  gender: null,
  dateOfBirth: null,
  address: { line1: null, line2: null, city: null, state: null, pincode: null },
  previousSchool: null,
  guardians: [],
  ...over,
});
const custom = [
  { key: 'c_house1', label: 'House', type: 'choice' as const, options: ['Red', 'Blue'], mode: 'required' as const },
];

describe('boxesFor', () => {
  it('asks only for what is missing, with the form words', () => {
    const boxes = boxesFor(['Gender', 'Date of birth', 'State', 'PIN code', 'Last name'], student(), []);
    expect(boxes.map(b => [b.key, b.label, b.kind])).toEqual([
      ['lastName', 'Last name', 'text'],
      ['gender', 'Gender', 'choice'],
      ['dateOfBirth', 'Date of birth', 'date'],
      ['address.state', 'State', 'choice'],
      ['address.pincode', 'PIN code', 'text'],
    ]);
  });

  it('asks for a parent (name, relation, mobile) when the student has none', () => {
    const boxes = boxesFor(["Parent's name", "Parent's mobile number"], student(), []);
    expect(boxes.map(b => b.key)).toEqual(['add.relation', 'add.name', 'add.mobile']);
  });

  it('asks for the mobile and the occupation of the parents who lack them, and for the missing mother or father', () => {
    const guardians = [
      { id: 'g1', name: 'Ravi', relation: 'Father', mobile: null, occupation: null },
    ];
    const boxes = boxesFor(["Parent's mobile number", "Parent's occupation", 'Father and mother'], student({ guardians }), []);
    expect(boxes.map(b => [b.key, b.label])).toEqual([
      ['g.g1.mobile', "Ravi's mobile number"],
      ['g.g1.occupation', "Ravi's occupation"],
      ['add.name', "Mother's name"],
      ['add.mobile', "Mother's mobile number"],
    ]);
  });

  it("asks for a field of the school's own by its label", () => {
    const boxes = boxesFor(['House'], student(), custom);
    expect(boxes).toEqual([
      expect.objectContaining({ key: 'custom.c_house1', label: 'House', kind: 'choice', options: ['Red', 'Blue'] }),
    ]);
  });
});

describe('checkFill', () => {
  it('says what is wrong in the website words', () => {
    const boxes = boxesFor(['PIN code', "Parent's name", "Parent's mobile number"], student(), []);
    const errors = checkFill(boxes, { 'address.pincode': '4620', 'add.name': 'A', 'add.mobile': '12345' });
    expect(errors).toEqual({
      'address.pincode': 'PIN code is 6 digits',
      'add.name': 'Enter the name',
      'add.mobile': 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9',
    });
    expect(checkFill(boxes, { 'address.pincode': '462001', 'add.name': 'Asha Verma', 'add.mobile': '' })).toEqual({});
  });
});

describe('requestsFor', () => {
  it('sends one change for the student, merged with what the student already has', () => {
    const s = student({
      address: { line1: '12 MG Road', line2: null, city: 'Bhopal', state: null, pincode: null },
      previousSchool: { name: 'Little Flower', lastClass: null, tcNumber: null },
    });
    const boxes = boxesFor(['Gender', 'State', 'PIN code', 'TC number'], s, []);
    const sent = requestsFor(boxes, { gender: 'Female', 'address.state': 'Madhya Pradesh', 'address.pincode': '462001', 'previous.tcNumber': 'TC/12' }, s);
    expect(sent.patch).toEqual({
      gender: 'Female',
      address: { line1: '12 MG Road', line2: null, city: 'Bhopal', state: 'Madhya Pradesh', pincode: '462001' },
      previousSchool: { name: 'Little Flower', lastClass: null, tcNumber: 'TC/12' },
    });
    expect(sent.guardians).toEqual([]);
    expect(sent.add).toBeNull();
  });

  it('sends nothing for a box left empty', () => {
    const boxes = boxesFor(['Gender', 'Date of birth'], student(), []);
    const sent = requestsFor(boxes, { gender: '', dateOfBirth: '2016-05-14' }, student());
    expect(sent.patch).toEqual({ dateOfBirth: '2016-05-14' });
    expect(requestsFor(boxes, {}, student())).toEqual({ patch: null, guardians: [], add: null });
  });

  it('adds a parent, and changes the mobile and the occupation of the ones the student has', () => {
    const guardians = [{ id: 'g1', name: 'Ravi', relation: 'Father', mobile: null, occupation: null }];
    const s = student({ guardians });
    const boxes = boxesFor(["Parent's mobile number", "Parent's occupation", 'Father and mother'], s, []);
    const sent = requestsFor(boxes, { 'g.g1.mobile': '9876543210', 'g.g1.occupation': 'Farmer', 'add.name': 'Sita Verma', 'add.mobile': '' }, s);
    expect(sent.guardians).toEqual([{ id: 'g1', body: { mobile: '9876543210', occupation: 'Farmer' } }]);
    expect(sent.add).toEqual({ name: 'Sita Verma', relation: 'Mother' });
    expect(sent.patch).toBeNull();
  });

  it('a first parent with the relation chosen', () => {
    const boxes = boxesFor(["Parent's name"], student(), []);
    expect(requestsFor(boxes, { 'add.relation': 'Mother', 'add.name': 'Sita Verma', 'add.mobile': '9876543210' }, student()).add).toEqual({
      name: 'Sita Verma',
      relation: 'Mother',
      mobile: '9876543210',
    });
  });

  it("sends a field of the school's own by its key", () => {
    const boxes = boxesFor(['House'], student(), custom);
    expect(requestsFor(boxes, { 'custom.c_house1': 'Red' }, student()).patch).toEqual({ custom: { c_house1: 'Red' } });
  });
});

describe('leftForWebsite', () => {
  it('names only what the phone has no box for', () => {
    expect(leftForWebsite(['Gender', "Parent's name", 'House', 'Smoker'], [...custom, { key: 'c_smoke', label: 'Smoker', type: 'yesNo' as const, options: [], mode: 'required' as const }])).toEqual(['Smoker']);
    expect(leftForWebsite(['Gender', 'Religion'], [])).toEqual(['Religion']);
  });
});

describe('which parent is lacking', () => {
  it('names the mother or the father the student does not have, and keeps the words when there is nobody to name', () => {
    expect(lackingParent(['Father'])).toBe('Mother');
    expect(lackingParent(['Mother', 'Guardian'])).toBe('Father');
    expect(lackingParent(['Father', 'Mother'])).toBeNull();
    expect(lackingParent([])).toBeNull();
    expect(missingLabel('Father and mother', ['Father'])).toBe("Mother's details");
    expect(missingLabel('Father and mother', [])).toBe('Father and mother');
    expect(missingLabel('Gender', ['Father'])).toBe('Gender');
  });
});

describe('the roll number (2026-12-17)', () => {
  it('is asked like the website does: a box of its own, a whole number from 1 to 999', () => {
    const boxes = boxesFor(['Roll number'], student(), []);
    expect(boxes.map(b => [b.key, b.label, b.kind])).toEqual([['rollNumber', 'Roll number', 'text']]);
    expect(leftForWebsite(['Roll number'], [])).toEqual([]);
    expect(checkFill(boxes, { rollNumber: '0' }).rollNumber).toBe('The roll number must be a whole number of up to 12 digits');
    expect(checkFill(boxes, { rollNumber: '12a' }).rollNumber).toBeTruthy();
    expect(checkFill(boxes, { rollNumber: '1000' }).rollNumber).toBeUndefined();
    expect(checkFill(boxes, { rollNumber: '123456789012' }).rollNumber).toBeUndefined();
    expect(checkFill(boxes, { rollNumber: '1234567890123' }).rollNumber).toBeTruthy();
    expect(checkFill(boxes, { rollNumber: '' })).toEqual({});
    expect(checkFill(boxes, { rollNumber: '12' })).toEqual({});
  });

  it('is sent on its own (the placement), never with the student details', () => {
    const boxes = boxesFor(['Gender', 'Roll number'], student(), []);
    const sent = requestsFor(boxes, { gender: 'Male', rollNumber: '12' }, student());
    expect(sent.patch).toEqual({ gender: 'Male' });
    expect(sent.roll).toBe(12);
    expect(requestsFor(boxes, { gender: 'Male', rollNumber: '' }, student()).roll).toBeUndefined();
  });

  it('alone is something to save (a student who lacks only the roll number)', () => {
    const boxes = boxesFor(['Roll number'], student(), []);
    expect(nothingToSend(requestsFor(boxes, { rollNumber: '12' }, student()))).toBe(false);
    expect(nothingToSend(requestsFor(boxes, { rollNumber: '' }, student()))).toBe(true);
    const more = boxesFor(['Gender'], student(), []);
    expect(nothingToSend(requestsFor(more, { gender: 'Male' }, student()))).toBe(false);
    expect(nothingToSend(requestsFor(more, {}, student()))).toBe(true);
  });
});
