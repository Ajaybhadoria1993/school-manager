/** A teacher's My class: the students of the class and the day's attendance, as the website does it. */
import React from 'react';
import { Alert, Text, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { addDays, todayInIndia, weekdayDay } from '@/core/utils/dates';
import { MyClassScreen } from '@/features/myclass/ui/MyClassScreen';

const mockNavigate = jest.fn();
jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

const mine = {
  classId: 'c1',
  sectionId: null,
  label: 'Class 1',
  post: 'class_teacher',
  subjects: [],
};
const taught = {
  classId: 'c2',
  sectionId: null,
  label: 'Class 2',
  post: null,
  subjects: ['Maths'],
};

const rows = [
  {
    id: 's1',
    name: 'Asha Verma',
    admissionNumber: 'ADM-1',
    place: { rollNumber: 1 },
    primaryGuardian: {
      name: 'Priya Verma',
      relation: 'Mother',
      mobile: '9876543210',
    },
  },
  {
    id: 's2',
    name: 'Rohit Jain',
    admissionNumber: 'ADM-2',
    place: { rollNumber: 2 },
    primaryGuardian: null,
  },
];

/** The leave written down for Rohit (s2), when there is one. */
let leaveOfRohit: object | null = null;
/** Whether the day's attendance is saved already. */
let daySaved = false;
/** Whether the sheet says this teacher may hand the day to another. */
let mayHandOver = false;
/** A teacher with no class of their own, handed one class's attendance today. */
let onlyHanded = false;
let handedBeside = false;

const sheet = (date: string) => ({
  classId: 'c1',
  sectionId: null,
  label: 'Class 1',
  date,
  holiday: null,
  saved: daySaved,
  markedBy: null,
  classTeacher: { id: 't', name: 'Poonam Jain' },
  counts: { present: 2, absent: 0, late: 0, leave: 0 },
  total: 2,
  canRecordLeave: true,
  students: rows.map((r, i) => ({
    id: r.id,
    name: r.name,
    admissionNumber: r.admissionNumber,
    rollNumber: i + 1,
    status: r.id === 's2' && leaveOfRohit ? 'leave' : 'present',
    reason: null,
    ...(r.id === 's2' && leaveOfRohit ? { leave: leaveOfRohit } : {}),
  })),
});

const asked: { method: string; url: string; params: unknown; body: unknown }[] =
  [];
/** The last request but for the marks beside the names, which the lists ask for by themselves. */
const lastAsked = () => asked.filter(a => a.url !== '/students/tags').at(-1);

function serve() {
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    const method = String(config.method);
    const params = (config.params ?? {}) as Record<string, unknown>;
    const body = config.data ? JSON.parse(String(config.data)) : undefined;
    asked.push({ method, url, params, body });
    let data: unknown;
    if (url === '/classroom/attendance/access') {
      data = {
        classId: 'c1',
        sectionId: null,
        label: 'Class 1',
        date: todayInIndia(),
        classTeacher: { id: 't', name: 'Poonam Jain' },
        given: null,
        teachers: [{ id: 't9', name: 'Kiran Rao' }],
      };
    } else if (url === '/classroom/my-class' && onlyHanded) {
      data = {
        classes: [],
        open: null,
        given: [{ classId: 'c1', sectionId: null, label: 'Class 1' }],
      };
    } else if (url === '/classroom/my-class' && handedBeside) {
      data = {
        classes: [taught],
        open: { ...taught, classTeacher: null, helper: null, students: rows },
        given: [{ classId: 'c1', sectionId: null, label: 'Class 1' }],
      };
    } else if (url === '/classroom/my-class') {
      const second = params.classId === 'c2';
      data = {
        classes: [mine, taught],
        open: second
          ? { ...taught, classTeacher: null, helper: null, students: rows }
          : {
              ...mine,
              takesAttendance: true,
              classTeacher: { id: 't', name: 'Poonam Jain' },
              helper: null,
              students: rows,
            },
      };
    } else if (url === '/timetable/my-class') {
      const slots = [
        {
          kind: 'period',
          label: 'P1',
          start: '08:00',
          end: '08:40',
          period: 1,
        },
        {
          kind: 'break',
          label: 'Break',
          start: '08:40',
          end: '08:50',
          period: null,
        },
        {
          kind: 'period',
          label: 'P2',
          start: '08:50',
          end: '09:30',
          period: 2,
        },
      ];
      data = {
        items: [
          {
            classId: 'c1',
            sectionId: null,
            label: 'Class 1',
            weekFrom: params.week === 1 ? '2026-12-14' : '2026-12-07',
            weekTo: params.week === 1 ? '2026-12-20' : '2026-12-13',
            offDays:
              params.week === 1
                ? [{ date: '2026-12-15', day: 2, title: 'Winter break' }]
                : [],
            week: {
              days: [
                { day: 1, name: 'Monday', slots },
                { day: 2, name: 'Tuesday', slots },
              ],
              cells: [
                {
                  day: 1,
                  period: 1,
                  lessons: [{ subjectId: 'm', teacherId: 't2', room: '12' }],
                },
                {
                  day: 1,
                  period: 2,
                  lessons: [{ subjectId: 'h', teacherId: null, room: null }],
                },
                {
                  day: 2,
                  period: 1,
                  lessons: [{ subjectId: 'h', teacherId: null, room: null }],
                },
              ],
              allotments: [
                { subjectId: 'm', subjectName: 'Maths', teacherId: 't2' },
                { subjectId: 'h', subjectName: 'Hindi', teacherId: 't1' },
              ],
              teachers: [
                { id: 't1', name: 'Poonam Jain' },
                { id: 't2', name: 'Ravi Kumar' },
              ],
            },
            subjects: [
              {
                subjectId: 'm',
                name: 'Maths',
                teacherName: 'Ravi Kumar',
                periods: 5,
                days: [1],
              },
              {
                subjectId: 'h',
                name: 'Hindi',
                teacherName: 'Poonam Jain',
                periods: 6,
                days: [1, 2],
              },
            ],
            today: {
              date: '2026-12-07',
              day: 1,
              off: null,
              special: null,
              lessons: [
                {
                  period: 1,
                  subjectName: 'Maths',
                  teacherName: 'Ravi Kumar',
                  substitute: { name: 'Sunita Rao', until: null },
                },
                { period: 2, subjectName: 'Hindi', teacherName: 'Poonam Jain' },
              ],
            },
            examDays: [
              {
                date: '2026-12-08',
                day: 2,
                replacesLessons: true,
                exams: [
                  { name: 'Half Yearly', typeLabel: 'Half yearly', full: true },
                ],
                papers: [
                  {
                    subject: { name: 'Science' },
                    startTime: '09:00',
                    endTime: '11:00',
                  },
                ],
              },
            ],
          },
        ],
      };
    } else if (url === '/classroom/my-class/teachers-away') {
      data = {
        items: [
          {
            classId: 'c1',
            sectionId: null,
            label: 'Class 1',
            teachers: [
              {
                teacherId: 't2',
                name: 'Ravi Kumar',
                subjects: ['Maths'],
                today: {
                  status: 'absent',
                  periods: [
                    {
                      period: 1,
                      start: '08:00',
                      end: '08:40',
                      subjectName: 'Maths',
                      substitute: 'Sunita Rao',
                    },
                  ],
                },
                leaves: [
                  {
                    fromDate: '2026-12-10',
                    toDate: '2026-12-12',
                    status: 'approved',
                  },
                ],
              },
              {
                teacherId: 't3',
                name: 'Geeta Nair',
                subjects: ['Art'],
                today: null,
                leaves: [],
              },
            ],
          },
        ],
      };
    } else if (url === '/classroom/my-class/teachers-attendance') {
      data = {
        classId: 'c1',
        sectionId: null,
        label: 'Class 1',
        date: params.date,
        holiday: null,
        teachers: [
          {
            teacherId: 't1',
            name: 'Poonam Jain',
            subjects: ['Hindi'],
            post: 'class_teacher',
            status: 'present',
            checkedInTime: '08:05',
            lateByMinutes: null,
          },
          {
            teacherId: 't2',
            name: 'Ravi Kumar',
            subjects: ['Maths', 'Science'],
            post: null,
            status: 'absent',
            checkedInTime: null,
            lateByMinutes: null,
          },
        ],
      };
    } else if (url === '/classroom/attendance' && method === 'get') {
      data = {
        ...sheet(String(params.date)),
        ...(mayHandOver ? { handOver: { given: null } } : {}),
      };
    } else if (url === '/classroom/attendance' && method === 'put') {
      daySaved = true;
      data = {
        ...sheet(body.date),
        saved: true,
        counts: { present: 1, absent: 1, late: 0, leave: 0 },
      };
    } else if (url === '/classroom/leaves/record') {
      leaveOfRohit = {
        id: 'l1',
        fromDate: body.fromDate,
        toDate: body.toDate,
        days: 1,
        reason: body.reason,
        appliedBy: 'Poonam Jain',
        removable: true,
      };
      data = {};
    } else if (url === '/classroom/leaves/l1/remove') {
      leaveOfRohit = null;
      data = {};
    } else if (url === '/classroom/my-class/register') {
      data = {
        label: 'Class 2',
        from: params.from,
        to: params.to,
        days: [{ date: params.to, weekday: 'Mon', holiday: null, taken: true }],
        students: [
          {
            id: 's2',
            name: 'Rohit Jain',
            admissionNumber: 'ADM-2',
            rollNumber: 2,
            records: [
              { date: '2026-12-03', status: 'absent' },
              { date: '2026-12-04', status: 'present' },
              { date: '2026-12-05', status: 'leave' },
            ],
            tally: {
              present: 1,
              absent: 1,
              late: 0,
              leave: 1,
              days: 3,
              percent: 33,
            },
          },
        ],
        summary: {
          students: 1,
          present: 1,
          absent: 1,
          late: 0,
          leave: 1,
          percent: 33,
        },
      };
    } else if (url === '/classroom/my-class/attendance') {
      data = {
        classId: 'c2',
        sectionId: null,
        label: 'Class 2',
        date: params.date,
        holiday: null,
        saved: true,
        counts: { present: 1, absent: 1, late: 0, leave: 0 },
        total: 2,
        students: [
          {
            id: 's1',
            name: 'Asha Verma',
            admissionNumber: 'ADM-1',
            rollNumber: 1,
            status: 'present',
          },
          {
            id: 's2',
            name: 'Rohit Jain',
            admissionNumber: 'ADM-2',
            rollNumber: 2,
            status: 'absent',
          },
        ],
      };
    }
    return {
      status: 200,
      statusText: '',
      headers: {},
      config,
      data: { success: true, data },
    };
  };
}

let client: QueryClient;
let tree: ReactTestRenderer.ReactTestRenderer;

const settle = async () => {
  for (let i = 0; i < 5; i += 1) {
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

const has = (label: string) =>
  tree.root.findAll(
    node =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === 'function',
  ).length > 0;

const press = async (label: string) => {
  const target = tree.root
    .findAll(
      node =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === 'function',
    )
    .at(-1);
  if (!target) {
    throw new Error(`no button "${label}"`);
  }
  await act(async () => target.props.onPress());
  await settle();
};

async function show(view?: 'attendance') {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <MyClassScreen tab initialView={view} />
      </QueryClientProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  asked.length = 0;
  leaveOfRohit = null;
  daySaved = false;
  mayHandOver = false;
  onlyHanded = false;
  handedBeside = false;
  serve();
  // "Are you sure?" before attendance is saved: the teacher says Save, unless a test says otherwise.
  jest
    .spyOn(Alert, 'alert')
    .mockImplementation((_title, _message, buttons) => {
      buttons
        ?.find(b => b.text === 'Save' || /^Yes/.test(b.text ?? ''))
        ?.onPress?.();
    });
  useSession.setState({
    user: {
      id: 'u',
      name: 'Poonam',
      role: 'teacher',
      tenantId: 's1',
    } as AuthUser,
  });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('the attendance handed to another teacher', () => {
  it('the class teacher chooses the teacher from the day’s sheet', async () => {
    mayHandOver = true;
    await show();
    await press('Attendance');
    await press('Give to another teacher');
    await press('Teacher');
    await press('Kiran Rao');
    await press('Save');
    expect(
      asked.find(
        a => a.method === 'put' && a.url === '/classroom/attendance/access',
      )?.body,
    ).toEqual({
      classId: 'c1',
      sectionId: null,
      date: todayInIndia(),
      teacherId: 't9',
    });
  });

  it('has no button for one who may not', async () => {
    await show();
    await press('Attendance');
    expect(has('Give to another teacher')).toBe(false);
  });

  it('the teacher it was given to takes that day, with no class of their own', async () => {
    onlyHanded = true;
    await show();
    expect(words()).toContain('Asha Verma');
    expect(has('Previous day')).toBe(false);
    // The day being marked is said, though no other can be chosen.
    expect(words()).toContain(weekdayDay(todayInIndia()));
    await press('Save attendance');
    expect(
      asked.find(a => a.method === 'put' && a.url === '/classroom/attendance')
        ?.body,
    ).toMatchObject({ classId: 'c1', date: todayInIndia() });
  });
});

describe('a teacher of another class who is handed one', () => {
  it('opened for attendance, lands on the class handed to them', async () => {
    handedBeside = true;
    await show('attendance');
    expect(words()).toContain('Asha Verma');
    await press('Save attendance');
    expect(
      asked.find(a => a.method === 'put' && a.url === '/classroom/attendance')
        ?.body,
    ).toMatchObject({ classId: 'c1' });
  });
});

describe('the students', () => {
  it('opens on the teacher’s own class with its students', async () => {
    await show();
    const text = words();
    expect(text).toContain('Asha Verma');
    expect(text).toContain('Roll 1 · ADM-1');
    expect(text).toContain('Class teacher: Poonam Jain');
    expect(has('Call Priya Verma')).toBe(true);
    expect(asked[0].params).toEqual({});
  });

  it('opens another class the teacher teaches', async () => {
    await show();
    await press('Class 2');
    expect(lastAsked()?.params).toEqual({ classId: 'c2', sectionId: 'none' });
  });
});

describe('taking attendance', () => {
  it('marks the class and saves every child once', async () => {
    await show();
    await press('Attendance');
    expect(lastAsked()?.params).toEqual({
      classId: 'c1',
      sectionId: 'none',
      date: todayInIndia(),
    });
    await press('Absent of Rohit Jain');
    const box = tree.root.findByType(TextInput);
    await act(async () => box.props.onChangeText('Fever'));
    await press('Save attendance');
    const put = asked.find(a => a.method === 'put');
    expect(put?.body).toEqual({
      classId: 'c1',
      sectionId: null,
      date: todayInIndia(),
      marks: [
        { studentId: 's1', status: 'present' },
        { studentId: 's2', status: 'absent', reason: 'Fever' },
      ],
    });
  });

  it('asks "Are you sure?" with the counts, and saves nothing until the teacher says Save', async () => {
    const alert = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_title, _message, buttons) => {
        buttons?.find(b => b.text === 'Yes, absent')?.onPress?.();
      });
    await show();
    await press('Attendance');
    await press('Absent of Rohit Jain');
    await press('Save attendance');
    expect(alert).toHaveBeenLastCalledWith(
      'Are you sure?',
      expect.stringContaining('1 present, 1 absent, 0 late, 0 on leave'),
      expect.any(Array),
    );
    expect(asked.some(a => a.method === 'put')).toBe(false);
    const buttons = alert.mock.calls.at(-1)?.[2] ?? [];
    expect(buttons.map(b => b.text)).toEqual(['Cancel', 'Save']);
    await act(async () => buttons[1].onPress?.());
    await settle();
    expect(asked.filter(a => a.method === 'put')).toHaveLength(1);
  });

  // 2026-12-10, the owner: once taken, the page asks "do you want to change the attendance?" first.
  it('a saved day is only read, until the teacher says to change it', async () => {
    daySaved = true;
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await show();
    await press('Attendance');
    expect(has('Absent of Rohit Jain')).toBe(false);
    expect(has('Mark all present')).toBe(false);
    expect(has('Save attendance')).toBe(false);
    await press('Change attendance');
    expect(alert).toHaveBeenLastCalledWith(
      'Change attendance?',
      expect.stringContaining('already saved'),
      expect.any(Array),
    );
    // Not until the teacher says Change.
    expect(has('Save attendance')).toBe(false);
    const buttons = alert.mock.calls.at(-1)?.[2] ?? [];
    expect(buttons.map(b => b.text)).toEqual(['Cancel', 'Change']);
    await act(async () => buttons[1].onPress?.());
    await settle();
    expect(has('Absent of Rohit Jain')).toBe(true);
    expect(has('Save attendance')).toBe(true);
    // Cancel drops what was tapped and goes back to reading.
    await press('Absent of Rohit Jain');
    await press('Cancel');
    expect(has('Save attendance')).toBe(false);
    expect(words()).toContain('Present\n2');
    expect(asked.some(a => a.method === 'put')).toBe(false);
  });

  it('once saved, the day is closed again to taps', async () => {
    await show();
    await press('Attendance');
    await press('Save attendance');
    expect(asked.filter(a => a.method === 'put')).toHaveLength(1);
    expect(has('Save attendance')).toBe(false);
    expect(has('Change attendance')).toBe(true);
  });

  it('marks everyone present again', async () => {
    await show();
    await press('Attendance');
    await press('Absent of Rohit Jain');
    await press('Mark all present');
    await press('Save attendance');
    const put = asked.find(a => a.method === 'put');
    expect(
      (put?.body as { marks: { status: string }[] }).marks.map(m => m.status),
    ).toEqual(['present', 'present']);
  });

  it('only shows a class the teacher does not hold, with no buttons to mark', async () => {
    await show();
    await press('Class 2');
    await press('Attendance');
    expect(lastAsked()?.url).toBe('/classroom/my-class/attendance');
    expect(words()).toContain('Rohit Jain');
    expect(has('Save attendance')).toBe(false);
    expect(has('Absent of Rohit Jain')).toBe(false);
  });
});

describe("the class's teachers", () => {
  it('lists who teaches which subjects and who came, for the class teacher', async () => {
    await show();
    await press('Teachers');
    const call = asked.find(
      a => a.url === '/classroom/my-class/teachers-attendance',
    );
    expect(call?.params).toMatchObject({ classId: 'c1', sectionId: 'none' });
    const text = words();
    expect(text).toContain('Poonam Jain');
    expect(text).toContain('Class teacher · Hindi · Came 8:05 AM');
    expect(text).toContain('Present');
    expect(text).toContain('Ravi Kumar');
    expect(text).toContain('Maths, Science');
    expect(text).toContain('Absent');
  });

  it('shows the teachers who are away today and whose leave is ahead, and leaves out the rest', async () => {
    await show();
    await press('Teachers');
    const text = words();
    expect(text).toContain('Away and leave ahead');
    expect(text).toContain('Absent today');
    expect(text).toContain('Maths → Sunita Rao');
    expect(text).toContain('Leave 10 Dec – 12 Dec (approved)');
    expect(text).not.toContain('Geeta Nair');
    // Asked once for all my classes, not at each day.
    expect(
      asked.filter(a => a.url === '/classroom/my-class/teachers-away'),
    ).toHaveLength(1);
  });

  it('opens what they taught', async () => {
    await show();
    await press('Teachers');
    await press('See what they taught');
    expect(mockNavigate).toHaveBeenCalledWith('Classwork');
  });

  it('a class the teacher only teaches has no Teachers tab', async () => {
    await show();
    await press('Class 2');
    expect(has('Teachers')).toBe(false);
  });
});

describe('the class week', () => {
  it('shows a day of the week: every period with its subject, teacher and room, the break, and who takes it when the teacher is away', async () => {
    await show();
    await press('Time table');
    const text = words();
    expect(text).toContain('Period 1');
    expect(text).toContain('Maths');
    expect(text).toContain('Ravi Kumar · Room 12');
    expect(text).toContain('Hindi');
    expect(text).toContain('Break · 8:40 AM – 8:50 AM');
    expect(text).toContain('Teacher away: Sunita Rao takes it');
    expect(text).toContain('Subjects and their teachers');
    expect(text).toContain('Maths');
  });

  it('shows the next week with its own days off, the lessons staying the same, and goes back', async () => {
    await show();
    await press('Time table');
    expect(words()).toContain('This week');
    expect(words()).toContain('7 Dec – 13 Dec');
    // Whose week this is.
    expect(words()).toContain('This week · Class 1');
    await press('Next week');
    const call = asked.filter(a => a.url === '/timetable/my-class').at(-1);
    expect(call?.params).toEqual({ week: 1 });
    expect(words()).toContain('Next week');
    expect(words()).toContain('14 Dec – 20 Dec');
    // Monday of next week has the lessons as usual.
    expect(words()).toContain('Ravi Kumar · Room 12');
    // Tuesday is a day off that week.
    await press('Tue');
    expect(words()).toContain('No classes: Winter break');
    expect(words()).not.toContain('Period 1');
    await press('Previous week');
    expect(words()).toContain('This week');
  });

  it('a day of a full exam shows the paper in place of the lessons', async () => {
    await show();
    await press('Time table');
    await press('Tue');
    const text = words();
    expect(text).toContain('Exam: Science 9:00 AM – 11:00 AM');
    expect(text).not.toContain('Period 1');
  });

  it('has no Time table tab for a teacher the school gave no timetable to', async () => {
    useSession.setState({
      user: {
        id: 'u',
        name: 'Poonam',
        role: 'teacher',
        tenantId: 's1',
        permissions: ['attendance.view'],
      } as AuthUser,
    });
    await show();
    expect(has('Teachers')).toBe(true);
    expect(has('Time table')).toBe(false);
  });
});

describe('leave', () => {
  const type = async (label: string, text: string) => {
    const box = tree.root.findAll(
      n => n.props.accessibilityLabel === label && n.type === TextInput,
    )[0];
    await act(async () => box.props.onChangeText(text));
  };
  const posted = () => asked.find(a => a.url === '/classroom/leaves/record');

  it('asks for the days and the reason when the class teacher taps Leave', async () => {
    await show();
    await press('Attendance');
    await press('Leave of Rohit Jain');
    expect(words()).toContain('Leave of Rohit Jain');
    // Nothing is written until the window is saved, and the reason is needed.
    await press('Save leave');
    expect(posted()).toBeUndefined();
    expect(words()).toContain('Write why the child will not come');
    await press('To: next day');
    await type('Reason for the leave', '  Fever  ');
    await press('Save leave');
    expect(posted()?.body).toEqual({
      studentId: 's2',
      fromDate: todayInIndia(),
      toDate: addDays(todayInIndia(), 1),
      reason: 'Fever',
    });
    // The child is now on Leave, and the day saves that.
    await press('Save attendance');
    const put = asked.find(a => a.method === 'put');
    expect(
      (put?.body as { marks: { studentId: string; status: string }[] }).marks,
    ).toEqual([
      { studentId: 's1', status: 'present' },
      { studentId: 's2', status: 'leave' },
    ]);
  });

  it('does not mark Leave when the window is cancelled', async () => {
    await show();
    await press('Attendance');
    await press('Leave of Rohit Jain');
    await press('Cancel');
    expect(posted()).toBeUndefined();
    await press('Save attendance');
    const put = asked.find(a => a.method === 'put');
    expect(
      (put?.body as { marks: { status: string }[] }).marks.map(m => m.status),
    ).toEqual(['present', 'present']);
  });

  it('says from which day to which and why, and takes a written leave away', async () => {
    leaveOfRohit = {
      id: 'l1',
      fromDate: '2026-12-05',
      toDate: '2026-12-07',
      days: 3,
      reason: 'Fever',
      appliedBy: 'Poonam Jain',
      removable: true,
    };
    const alert = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_title, _message, buttons) => {
        buttons?.find(b => b.text === 'Remove')?.onPress?.();
      });
    await show();
    await press('Attendance');
    expect(words()).toContain('On leave 5 Dec to 7 Dec (3 days)');
    expect(words()).toContain('Fever · Poonam Jain');
    await press('Remove leave of Rohit Jain');
    expect(alert).toHaveBeenCalled();
    expect(asked.some(a => a.url === '/classroom/leaves/l1/remove')).toBe(true);
    alert.mockRestore();
  });
});

describe('the register, only to look at', () => {
  it('shows a teacher of the class who came on which days, and who did not', async () => {
    await show();
    await press('Class 2');
    await press('Attendance');
    await press('Register');
    const call = asked.find(a => a.url === '/classroom/my-class/register');
    expect(call?.params).toMatchObject({ classId: 'c2', sectionId: 'none' });
    const text = words();
    expect(text).toContain('Rohit Jain');
    expect(text).toContain('1 came · 1 absent · 1 leave');
    expect(text).toContain('33%');
    expect(text).toContain('Absent: 3 Dec');
    expect(text).toContain('On leave: 5 Dec');
    // Looked at only: no mark buttons, no save.
    expect(has('Save attendance')).toBe(false);
  });
});

describe('half day, and late (2026-12-18)', () => {
  const sentMarks = () =>
    (
      asked.find(a => a.method === 'put' && a.url === '/classroom/attendance')
        ?.body as { marks: object[] } | undefined
    )?.marks;
  const lit = (label: string) =>
    tree.root
      .findAll(
        n =>
          n.props.accessibilityLabel === label &&
          typeof n.props.onPress === 'function',
      )
      .at(-1)!.props.accessibilityState.selected;

  it('lights P beside L for a child who came late', async () => {
    await show();
    await press('Attendance');
    await press('Late of Rohit Jain');
    expect(lit('Late of Rohit Jain')).toBe(true);
    expect(lit('Present of Rohit Jain')).toBe(true);
  });

  it('H asks for the periods the child was there, and will not save without them', async () => {
    await show();
    await press('Attendance');
    await press('Half day of Rohit Jain');
    await press('Save attendance');
    expect(sentMarks()).toBeUndefined();
    await press('4 periods for Rohit Jain');
    await press('Save attendance');
    expect(sentMarks()?.[1]).toEqual({
      studentId: 's2',
      status: 'half_day',
      periods: 4,
    });
  });
});
