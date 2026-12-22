import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { readYearOf, runningYearOf, type MoneyYear } from "../../accounts/services/yearOf";
import { classLabels } from "../../fees/services/accountView";
import { Enrolment } from "../../students/models/Enrolment";
import { Guardian } from "../../students/models/Guardian";
import { Student } from "../../students/models/Student";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { personOf } from "../../users/services/personOf";
import { EventChoice, type IEventChoice } from "../models/EventChoice";
import { EventCounter } from "../models/EventCounter";
import { EventReceipt, type IEventReceipt } from "../models/EventReceipt";
import { SchoolEvent, type ISchoolEvent } from "../models/SchoolEvent";
import type { CancelInput, ChoiceInput, EventInput, PayInput, StudentsQuery } from "../schemas/schoolEvents.schemas";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const invalid = (path: string, message: string) => ApiError.badRequest("Validation failed", "VALIDATION_ERROR", [{ path, message }]);
const EVENT_NOT_FOUND = () => ApiError.notFound("That event is not here", "EVENT_NOT_FOUND");
const STUDENT_NOT_FOUND = () => ApiError.notFound("That child is not on this event", "STUDENT_NOT_FOUND");
const HAS_MONEY = (message: string) => ApiError.conflict(message, "EVENT_HAS_MONEY");

export type RowStatus = "paid" | "part" | "due" | "not_joining" | "not_asked" | "joining" | "free";

/** A child on an event, with what they paid and owe. */
interface Row {
  studentId: string;
  classId: string;
  choice: "yes" | "no" | null;
  paid: number;
  due: number;
  status: RowStatus;
}

/** "upcoming", "on" (today is one of its days) or "over". */
const statusOf = (e: Pick<ISchoolEvent, "startDate" | "endDate">, today = todayInIndia()) => (e.startDate > today ? "upcoming" : e.endDate >= today ? "on" : "over");

export const receiptDto = (r: IEventReceipt) => ({
  id: r._id.toString(),
  number: r.number,
  eventId: r.eventId.toString(),
  eventTitle: r.eventTitle,
  studentId: r.studentId.toString(),
  studentName: r.studentName,
  paidOn: r.paidOn,
  amount: r.amount,
  mode: r.mode,
  reference: r.reference,
  note: r.note,
  receivedBy: r.receivedBy.name,
  status: r.cancelled ? ("cancelled" as const) : ("valid" as const),
  cancelled: r.cancelled ? { at: r.cancelled.at.toISOString(), by: r.cancelled.by.name, reason: r.cancelled.reason } : null,
});

/** What a child's row says, from the event, their yes / no, and the money they gave. */
function rowOf(event: ISchoolEvent, studentId: string, classId: string, choice: IEventChoice | undefined, paid: number): Row {
  const said: Row["choice"] = choice ? (choice.joining ? "yes" : "no") : paid > 0 ? "yes" : null;
  const row = { studentId, classId, choice: event.participation === "optional" ? said : null, paid, due: 0 };
  if (event.participation === "optional" && said === "no") return { ...row, status: "not_joining" };
  if (!event.charge) return { ...row, status: event.participation === "optional" ? (said === "yes" ? "joining" : "not_asked") : "free" };
  if (event.participation === "optional" && said === null) return { ...row, status: "not_asked" };
  const due = Math.max(0, event.charge.amount - paid);
  return { ...row, due, status: due === 0 ? "paid" : paid > 0 ? "part" : "due" };
}

/**
 * The children of some events of one session: every active child of the event's classes (all of them for the whole school), and anyone who
 * paid for it or answered for it since (a child who left keeps their receipt). Read in one go for a list of events.
 */
async function rowsOf(school: Types.ObjectId, yearId: Types.ObjectId, events: ISchoolEvent[]): Promise<Map<string, Row[]>> {
  const ids = events.map((e) => e._id);
  const [enrolments, receipts, choices] = await Promise.all([
    Enrolment.find({ tenantId: school, academicYearId: yearId, status: "active" }).select("studentId classId").lean(),
    EventReceipt.find({ tenantId: school, eventId: { $in: ids }, cancelled: null }).select("eventId studentId amount").lean(),
    EventChoice.find({ tenantId: school, eventId: { $in: ids } }).lean<IEventChoice[]>(),
  ]);
  const active = await Student.find({ tenantId: school, _id: { $in: enrolments.map((e) => e.studentId) }, status: "active" }).select("_id").lean();
  const isActive = new Set(active.map((s) => s._id.toString()));
  const classOf = new Map(enrolments.map((e) => [e.studentId.toString(), e.classId.toString()]));
  // A child who paid or answered but is not active now: their class of that session, if any.
  const others = [...new Set([...receipts, ...choices].map((x) => x.studentId.toString()).filter((id) => !isActive.has(id)))];
  if (others.length) {
    for (const e of await Enrolment.find({ tenantId: school, academicYearId: yearId, studentId: { $in: others.map(asId) } }).select("studentId classId").lean()) classOf.set(e.studentId.toString(), e.classId.toString());
  }
  const out = new Map<string, Row[]>();
  for (const event of events) {
    const key = event._id.toString();
    const classes = new Set(event.classIds.map(String));
    const paid = new Map<string, number>();
    for (const r of receipts) if (r.eventId.equals(event._id)) paid.set(r.studentId.toString(), (paid.get(r.studentId.toString()) ?? 0) + r.amount);
    const said = new Map(choices.filter((c) => c.eventId.equals(event._id)).map((c) => [c.studentId.toString(), c]));
    const members = new Set<string>();
    for (const e of enrolments) {
      const id = e.studentId.toString();
      if (isActive.has(id) && (classes.size === 0 || classes.has(e.classId.toString()))) members.add(id);
    }
    for (const id of [...paid.keys(), ...said.keys()]) members.add(id);
    out.set(
      key,
      [...members].map((id) => rowOf(event, id, classOf.get(id) ?? "", said.get(id), paid.get(id) ?? 0))
    );
  }
  return out;
}

function figuresOf(event: ISchoolEvent, rows: Row[], collected: number) {
  const count = (status: RowStatus) => rows.filter((r) => r.status === status).length;
  const optional = event.participation === "optional";
  const joining = optional ? rows.filter((r) => r.choice === "yes").length : rows.length;
  return {
    students: rows.length,
    joining,
    notJoining: optional ? count("not_joining") : 0,
    notAsked: optional ? count("not_asked") : 0,
    paid: count("paid"),
    part: count("part"),
    due: count("due"),
    expected: event.charge ? event.charge.amount * rows.filter((r) => r.status === "paid" || r.status === "part" || r.status === "due").length : 0,
    collected,
    left: rows.reduce((s, r) => s + r.due, 0),
  };
}

async function classNamesOf(school: Types.ObjectId, events: ISchoolEvent[]) {
  const ids = [...new Set(events.flatMap((e) => e.classIds.map(String)))];
  const classes = ids.length ? await SchoolClass.find({ tenantId: school, _id: { $in: ids.map(asId) } }).select("name order").lean() : [];
  return new Map(classes.map((c) => [c._id.toString(), { name: c.name, order: (c as { order?: number }).order ?? 0 }]));
}

async function dtos(school: Types.ObjectId, yearId: Types.ObjectId, events: ISchoolEvent[]) {
  const [rows, names, money] = await Promise.all([
    rowsOf(school, yearId, events),
    classNamesOf(school, events),
    EventReceipt.aggregate<{ _id: Types.ObjectId; amount: number }>([{ $match: { tenantId: school, eventId: { $in: events.map((e) => e._id) }, cancelled: null } }, { $group: { _id: "$eventId", amount: { $sum: "$amount" } } }]),
  ]);
  const collected = new Map(money.map((m) => [m._id.toString(), m.amount]));
  const today = todayInIndia();
  return events.map((e) => {
    const classes = e.classIds.map((id) => ({ id: id.toString(), ...(names.get(id.toString()) ?? { name: "Class", order: 0 }) })).sort((a, b) => a.order - b.order);
    return {
      id: e._id.toString(),
      title: e.title,
      startDate: e.startDate,
      endDate: e.endDate,
      everyone: e.classIds.length === 0,
      classIds: classes.map((c) => c.id),
      classNames: classes.map((c) => c.name),
      note: e.note,
      charge: e.charge ? { amount: e.charge.amount, dueDate: e.charge.dueDate ?? null } : null,
      participation: e.participation,
      status: statusOf(e, today),
      createdBy: e.createdBy.name,
      figures: figuresOf(e, rows.get(e._id.toString()) ?? [], collected.get(e._id.toString()) ?? 0),
    };
  });
}

async function nextNumber(school: Types.ObjectId, year: MoneyYear) {
  const take = () => EventCounter.findOneAndUpdate({ tenantId: school, academicYearId: year._id }, { $inc: { seq: 1 } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
  const counter = await take().catch((err: { code?: number }) => {
    if (err.code !== 11000) throw err;
    return take();
  });
  return { seq: counter!.seq, number: `EV/${year.name}/${String(counter!.seq).padStart(4, "0")}` };
}

/** Each class asked for is the school's. */
async function checkClasses(school: Types.ObjectId, classIds: string[]) {
  if (classIds.length === 0) return;
  const found = await SchoolClass.countDocuments({ tenantId: school, _id: { $in: classIds.map(asId) } });
  if (found !== classIds.length) throw ApiError.notFound("Class not found", "CLASS_NOT_FOUND");
}

/** An event of a session that is over is only looked at. */
async function openEvent(school: Types.ObjectId, id: string) {
  const event = await SchoolEvent.findOne({ tenantId: school, _id: id }).lean<ISchoolEvent>();
  if (!event) throw EVENT_NOT_FOUND();
  const year = await runningYearOf(school);
  if (!year._id.equals(event.academicYearId)) throw ApiError.conflict("This event is of a session that is over", "YEAR_CLOSED");
  return { event, year };
}

async function oneRow(school: Types.ObjectId, event: ISchoolEvent, studentId: string) {
  const row = (await rowsOf(school, event.academicYearId, [event])).get(event._id.toString())!.find((r) => r.studentId === studentId);
  if (!row) throw STUDENT_NOT_FOUND();
  return row;
}

export class SchoolEventsService {
  /** The events of the session being looked at, the next ones first, then the ones that are over (the latest first). */
  static async list(tenantId: string) {
    const school = asId(tenantId);
    const year = await readYearOf(school).catch((err: { code?: string }) => (err.code === "NO_ACADEMIC_YEAR" ? null : Promise.reject(err)));
    if (!year) return { year: null, items: [] };
    const events = await SchoolEvent.find({ tenantId: school, academicYearId: year._id }).lean<ISchoolEvent[]>();
    const today = todayInIndia();
    const coming = events.filter((e) => e.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate));
    const over = events.filter((e) => e.endDate < today).sort((a, b) => b.startDate.localeCompare(a.startDate));
    return { year: { id: year._id.toString(), name: year.name, status: year.status }, items: await dtos(school, year._id, [...coming, ...over]) };
  }

  static async get(tenantId: string, id: string) {
    const school = asId(tenantId);
    const event = await SchoolEvent.findOne({ tenantId: school, _id: id }).lean<ISchoolEvent>();
    if (!event) throw EVENT_NOT_FOUND();
    return (await dtos(school, event.academicYearId, [event]))[0];
  }

  static async exists(tenantId: string, id: string) {
    if (!(await SchoolEvent.exists({ tenantId: asId(tenantId), _id: id }))) throw EVENT_NOT_FOUND();
  }

  static async create(tenantId: string, userId: string, input: EventInput) {
    const school = asId(tenantId);
    await checkClasses(school, input.classIds);
    const year = await runningYearOf(school);
    const made = await SchoolEvent.create({
      tenantId: school,
      academicYearId: year._id,
      title: input.title,
      startDate: input.startDate,
      endDate: input.endDate ?? input.startDate,
      classIds: input.classIds.map(asId),
      note: input.note,
      charge: input.charge ? { amount: input.charge.amount, dueDate: input.charge.dueDate ?? null } : null,
      participation: input.participation,
      createdBy: await personOf(userId),
    });
    return (await dtos(school, year._id, [made.toObject<ISchoolEvent>()]))[0];
  }

  /**
   * The whole event as the window sends it. Once money was taken, the amount and who takes part stay as they are, and no class whose child
   * paid can be taken off (the receipts would be about an event they are no longer on).
   */
  static async update(tenantId: string, id: string, input: EventInput) {
    const school = asId(tenantId);
    const { event } = await openEvent(school, id);
    await checkClasses(school, input.classIds);
    const receipts = await EventReceipt.find({ tenantId: school, eventId: event._id, cancelled: null }).select("studentId").lean();
    if (receipts.length > 0) {
      if (!input.charge || input.charge.amount !== event.charge?.amount) throw HAS_MONEY("Money was taken for this event: the amount cannot change");
      if (input.participation !== event.participation) throw HAS_MONEY("Money was taken for this event: who takes part cannot change");
      if (input.classIds.length > 0) {
        const keep = new Set(input.classIds);
        const places = await Enrolment.find({ tenantId: school, academicYearId: event.academicYearId, studentId: { $in: receipts.map((r) => r.studentId) } }).select("classId").lean();
        if (places.some((p) => !keep.has(p.classId.toString()))) throw HAS_MONEY("A child of a class you took off has paid: cancel the receipt first");
      }
    }
    const done = await SchoolEvent.findOneAndUpdate(
      { tenantId: school, _id: event._id },
      {
        $set: {
          title: input.title,
          startDate: input.startDate,
          endDate: input.endDate ?? input.startDate,
          classIds: input.classIds.map(asId),
          note: input.note,
          charge: input.charge ? { amount: input.charge.amount, dueDate: input.charge.dueDate ?? null } : null,
          participation: input.participation,
        },
      },
      { new: true }
    ).lean<ISchoolEvent>();
    if (!done) throw EVENT_NOT_FOUND();
    return (await dtos(school, done.academicYearId, [done]))[0];
  }

  /** An event no money was ever taken for goes, with its yes / no answers; one with receipts (even cancelled ones) stays. */
  static async remove(tenantId: string, id: string) {
    const school = asId(tenantId);
    const { event } = await openEvent(school, id);
    if (await EventReceipt.exists({ tenantId: school, eventId: event._id })) throw HAS_MONEY("Money was taken for this event: it cannot be taken off");
    await EventChoice.deleteMany({ tenantId: school, eventId: event._id });
    await SchoolEvent.deleteOne({ tenantId: school, _id: event._id });
    return { id };
  }

  /** The children of the event with their class, a parent to call, and what they paid; filtered by class, status and a name. */
  static async students(tenantId: string, id: string, q: StudentsQuery) {
    const school = asId(tenantId);
    const event = await SchoolEvent.findOne({ tenantId: school, _id: id }).lean<ISchoolEvent>();
    if (!event) throw EVENT_NOT_FOUND();
    const all = (await rowsOf(school, event.academicYearId, [event])).get(event._id.toString())!;
    const students = await Student.find({ tenantId: school, _id: { $in: all.map((r) => asId(r.studentId)) } }).select("firstName lastName admissionNumber guardians status").lean();
    const guardians = await Guardian.find({ tenantId: school, _id: { $in: students.flatMap((s) => s.guardians.map((g) => g.guardianId)) } }).select("name mobile").lean();
    const guardianOf = new Map(guardians.map((g) => [g._id.toString(), g]));
    const studentOf = new Map(students.map((s) => [s._id.toString(), s]));
    const [labels, classes] = await Promise.all([classLabels(school, event.academicYearId, students.map((s) => s._id)), SchoolClass.find({ tenantId: school }).select("_id").sort({ order: 1, nameKey: 1 }).lean()]);
    const order = new Map(classes.map((c, i) => [c._id.toString(), i]));
    const words = q.q?.toLowerCase() ?? "";
    const items = all
      .flatMap((r) => {
        const s = studentOf.get(r.studentId);
        if (!s) return [];
        const links = [...s.guardians].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
        const firstLink = links.find((l) => guardianOf.has(l.guardianId.toString()));
        const found = firstLink ? guardianOf.get(firstLink.guardianId.toString()) : undefined;
        const parent = found ? { ...found, name: firstLink?.name || found.name } : undefined;
        return [{ ...r, name: `${s.firstName} ${s.lastName ?? ""}`.trim(), admissionNumber: s.admissionNumber, classLabel: labels.get(r.studentId) ?? "", left: s.status !== "active", guardian: parent ? { name: parent.name, mobile: parent.mobile ?? null } : null, mobiles: links.map((l) => guardianOf.get(l.guardianId.toString())?.mobile ?? "") }];
      })
      .filter((r) => !q.classId || r.classId === q.classId)
      .filter((r) => !words || r.name.toLowerCase().includes(words) || r.admissionNumber.toLowerCase().includes(words) || r.mobiles.some((m) => m.includes(words)))
      .filter((r) => {
        if (q.show === "due") return r.status === "due" || r.status === "part";
        if (q.show === "paid") return r.status === "paid";
        if (q.show === "joining") return r.choice === "yes";
        if (q.show === "not_joining") return r.status === "not_joining";
        if (q.show === "not_asked") return r.status === "not_asked";
        return true;
      })
      .sort((a, b) => (order.get(a.classId) ?? 999) - (order.get(b.classId) ?? 999) || a.name.localeCompare(b.name))
      .map(({ mobiles: _mobiles, ...r }) => r);
    return { items, count: items.length };
  }

  /** The money a child's family gave for the event: never more than is still to pay; for an optional event it also says the child takes part. */
  static async pay(tenantId: string, userId: string, id: string, studentId: string, input: PayInput) {
    const school = asId(tenantId);
    const { event, year } = await openEvent(school, id);
    if (!event.charge) throw ApiError.conflict("This event asks no money", "EVENT_FREE");
    const row = await oneRow(school, event, studentId);
    if (row.status === "not_joining") throw ApiError.conflict("The parents said this child is not taking part", "NOT_JOINING");
    // A child not asked yet: paying says they take part, so the whole sum is due.
    const due = row.status === "not_asked" ? Math.max(0, event.charge.amount - row.paid) : row.due;
    if (due <= 0) throw ApiError.conflict("This child has paid in full", "EVENT_PAID");
    if (input.amount > due) throw invalid("amount", `Only ${rupees(due)} is still to pay`);
    const student = await Student.findOne({ tenantId: school, _id: studentId }).select("firstName lastName").lean();
    const by = await personOf(userId);
    const { seq, number } = await nextNumber(school, year);
    const made = await EventReceipt.create({
      tenantId: school,
      academicYearId: year._id,
      eventId: event._id,
      studentId: asId(studentId),
      seq,
      number,
      paidOn: input.paidOn ?? todayInIndia(),
      amount: input.amount,
      mode: input.mode,
      reference: input.reference,
      note: input.note,
      eventTitle: event.title,
      studentName: student ? `${student.firstName} ${student.lastName ?? ""}`.trim() : "Student",
      receivedBy: by,
      cancelled: null,
    });
    if (event.participation === "optional") {
      await EventChoice.updateOne({ tenantId: school, eventId: event._id, studentId: asId(studentId) }, { $set: { joining: true, by }, $setOnInsert: { academicYearId: year._id } }, { upsert: true });
    }
    return receiptDto(made.toObject<IEventReceipt>());
  }

  /** Yes or no for an optional event, as the parents told the office; null: back to not asked. A child who paid stays "yes". */
  static async choose(tenantId: string, userId: string, id: string, studentId: string, input: ChoiceInput) {
    const school = asId(tenantId);
    const { event, year } = await openEvent(school, id);
    if (event.participation !== "optional") throw ApiError.conflict("Every child of the classes takes part in this event", "EVENT_NOT_OPTIONAL");
    const row = await oneRow(school, event, studentId);
    if (input.joining !== true && row.paid > 0) throw HAS_MONEY("This child has paid: cancel the receipt first");
    const where = { tenantId: school, eventId: event._id, studentId: asId(studentId) };
    if (input.joining === null) await EventChoice.deleteOne(where);
    else await EventChoice.updateOne(where, { $set: { joining: input.joining, by: await personOf(userId) }, $setOnInsert: { academicYearId: year._id } }, { upsert: true });
    return oneRow(school, event, studentId);
  }

  static async receipts(tenantId: string, id: string) {
    const school = asId(tenantId);
    await SchoolEventsService.exists(tenantId, id);
    const list = await EventReceipt.find({ tenantId: school, eventId: asId(id) }).sort({ seq: -1 }).lean<IEventReceipt[]>();
    return { items: list.map(receiptDto) };
  }

  /** A wrong receipt is cancelled with its reason, never deleted: the money is due again. */
  static async cancelReceipt(tenantId: string, userId: string, id: string, receiptId: string, input: CancelInput) {
    const school = asId(tenantId);
    await openEvent(school, id);
    const by = await personOf(userId);
    const done = await EventReceipt.findOneAndUpdate({ tenantId: school, _id: receiptId, eventId: asId(id), cancelled: null }, { $set: { cancelled: { at: new Date(), by, reason: input.reason } } }, { new: true }).lean<IEventReceipt>();
    if (!done) {
      if (!(await EventReceipt.exists({ tenantId: school, _id: receiptId, eventId: asId(id) }))) throw ApiError.notFound("That receipt is not here", "RECEIPT_NOT_FOUND");
      throw ApiError.conflict("This receipt is already cancelled", "RECEIPT_CANCELLED");
    }
    return receiptDto(done);
  }

  /** The events on the calendar's days, as calendar items of the Events tab ("function": changed there, not on the calendar). */
  static async calendarItems(tenantId: string, from?: string, to?: string) {
    const school = asId(tenantId);
    const filter: Record<string, unknown> = { tenantId: school };
    if (to) filter.startDate = { $lte: to };
    if (from) filter.endDate = { $gte: from };
    const events = await SchoolEvent.find(filter).sort({ startDate: 1 }).lean<ISchoolEvent[]>();
    const names = await classNamesOf(school, events);
    return events.map((e) => {
      const classes = e.classIds.map((c) => names.get(c.toString())).filter((c): c is { name: string; order: number } => !!c).sort((a, b) => a.order - b.order).map((c) => c.name);
      const money = e.charge ? `${rupees(e.charge.amount)} a child${e.participation === "optional" ? " who takes part" : ""}` : null;
      const note = [classes.length ? classes.join(", ") : null, money, e.note].filter((x): x is string => !!x).join(" · ");
      return { id: e._id.toString(), title: e.title, kind: "event" as const, startDate: e.startDate, endDate: e.endDate, note: note || null, source: "function" as const };
    });
  }
}

/** The event money taken between two days (both included), for the day book. */
export async function eventMoneyBetween(school: Types.ObjectId, from: string, to: string) {
  return EventReceipt.find({ tenantId: school, paidOn: { $gte: from, $lte: to }, cancelled: null }).lean<IEventReceipt[]>();
}
