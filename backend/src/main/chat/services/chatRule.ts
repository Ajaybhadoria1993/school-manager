import { Types } from "mongoose";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { classTeacherUnits, teacherOfUser } from "../../classroom/services/access";
import { FULL_ACCESS_ROLES } from "../../permissions/constants";
import { ClassTeacher } from "../../staff/models/ClassTeacher";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { Guardian } from "../../students/models/Guardian";
import { Student } from "../../students/models/Student";
import { fullName, placesOf, placeTitle } from "../../students/services/shared";
import { recordsOfSchool } from "../../tenants/services/schoolSides";
import { User, type IUser } from "../../users/models/User";
import { CHAT_ROLES, CHAT_STAFF_ROLES, DESK_ROLES, READ_ONLY, type DeskRole } from "../constants";
import { ChatBlock } from "../models/ChatBlock";
import { ChatMessage } from "../models/ChatMessage";

/**
 * Who may write to whom (the owner, 2027-01-01), in one place: the lists, the search, sending and reading all ask here.
 *
 *  - The people of the school write to each other, as before.
 *  - A parent writes to the class teacher of their child, the reception and the accounts, and to nobody else. The same three write to them: a
 *    class teacher to the parents of their own class, the reception and the accounts to every parent.
 *  - The admin and the principal write to everyone. A parent can answer them, but not start.
 *  - Parents never write to each other.
 *  - Anyone may block anyone, except the admin and the principal: they write to everyone, and look at what is reported. A person whose chat
 *    the school has stopped still has those two.
 *
 * It goes by the class and the class teacher of TODAY. A conversation from before (the child moved up, the teacher changed) stays there for
 * both to read, and takes no new message.
 */

/** Who asks: their login, its role, and the medium they have open (`req.user`). */
export interface ChatCaller {
  userId: string;
  role: string;
  tenantId: string;
}

/** The school as chat sees it: all its mediums and branches. The messages are kept under its own record (the first). */
export interface ChatSchool {
  records: Types.ObjectId[];
  root: Types.ObjectId;
}

export async function chatSchoolOf(tenantId: string): Promise<ChatSchool> {
  const records = await recordsOfSchool(tenantId);
  return { records, root: records[0] };
}

/** A conversation's key: its two people, always in the same order. */
export const pairOf = (a: string, b: string) => [a, b].sort().join(":");

type Login = Pick<IUser, "_id" | "name" | "role" | "roleLabel" | "tenantId" | "isActive" | "invitePending" | "chatAt">;
export const LOGIN_FIELDS = "name role roleLabel tenantId isActive invitePending chatAt";
const isOpen = (u: Login) => u.isActive && !u.invitePending;
/** The open logins of the people who work at the school. */
export const staffLogins = (school: ChatSchool) => ({ tenantId: { $in: school.records }, isActive: true, invitePending: { $ne: true }, role: { $in: CHAT_STAFF_ROLES } });

export const runsSchool = (role: string) => FULL_ACCESS_ROLES.includes(role);
const isDesk = (role: string): role is DeskRole => (DESK_ROLES as readonly string[]).includes(role);
const roleWord = (role: string) => role.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/** A class (or one section of it) of one medium, as a key to compare. */
const unitKey = (side: Types.ObjectId | string, classId: Types.ObjectId | string, sectionId: Types.ObjectId | string | null | undefined) => `${side}:${classId}:${sectionId ?? ""}`;

// ---- Parents -------------------------------------------------------------------------------------------------------------------------
interface ChildCard {
  firstName: string;
  name: string;
  /** This year's class; null for a child who has none yet. */
  place: { classId: string; sectionId: string | null; label: string } | null;
}

export interface ParentCard {
  name: string;
  /** The medium their login belongs to (a parent with children in two mediums has a login in each). */
  side: Types.ObjectId;
  /** Their children studying there now, whose primary contact they are. None: their app is closed. */
  children: ChildCard[];
}

/** These parents with their children, by their login. */
async function parentCards(parents: Login[]): Promise<Map<string, ParentCard>> {
  const cards = new Map<string, ParentCard>(parents.flatMap((p) => (p.tenantId ? [[p._id.toString(), { name: p.name, side: p.tenantId, children: [] }]] : [])));
  const sides = [...new Set([...cards.values()].map((c) => c.side.toString()))].map((id) => new Types.ObjectId(id));
  await Promise.all(
    sides.map(async (side) => {
      const logins = parents.filter((p) => p.tenantId?.equals(side)).map((p) => p._id);
      const guardians = await Guardian.find({ tenantId: side, userId: { $in: logins } }).select("name userId").lean();
      if (guardians.length === 0) return;
      const [students, yearId] = await Promise.all([
        Student.find({ tenantId: side, status: "active", guardians: { $elemMatch: { guardianId: { $in: guardians.map((g) => g._id) }, isPrimary: true } } })
          .select("firstName lastName guardians.guardianId guardians.isPrimary")
          .sort({ nameKey: 1 })
          .lean(),
        AcademicYearService.activeYearId(side),
      ]);
      const places = await placesOf(side, yearId, students.map((s) => s._id));
      for (const g of guardians) {
        const card = cards.get(g.userId!.toString())!;
        card.name = g.name;
        for (const s of students.filter((one) => one.guardians.some((link) => link.isPrimary && link.guardianId.equals(g._id)))) {
          const place = places.get(s._id.toString());
          card.children.push({
            firstName: s.firstName,
            name: fullName(s),
            place: place ? { classId: place.classId, sectionId: place.sectionId, label: placeTitle(place.className, place.sectionName, place.sectionCount) } : null,
          });
        }
      }
    })
  );
  return cards;
}

/** "Parent of Asha Verma (Class 5A), Kabir Verma (Class 2)". */
const parentLabel = (card: ParentCard | undefined) =>
  card?.children.length ? `Parent of ${card.children.map((c) => (c.place ? `${c.name} (${c.place.label})` : c.name)).join(", ")}` : "Parent";

/** "Asha", "Asha and Kabir", "Asha, Kabir and Mira". */
const namesOf = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

// ---- Reception and accounts ----------------------------------------------------------------------------------------------------------
interface Seat {
  side: string;
  userId: string;
  name: string;
  role: DeskRole;
}

/**
 * The reception and the accounts of the school, by the medium each works in. It goes by their post on the staff, since an accountant who also
 * teaches signs in as a teacher; a login with no staff record counts where it was made.
 */
async function seatsOf(school: ChatSchool): Promise<Seat[]> {
  const posts = (
    await Promise.all(school.records.map((tenantId) => StaffMember.find({ tenantId, role: { $in: DESK_ROLES }, userId: { $type: "objectId" } }).select("tenantId userId role status").lean()))
  ).flat();
  const logins = await User.find({ ...staffLogins(school), $or: [{ role: { $in: DESK_ROLES } }, { _id: { $in: posts.map((p) => p.userId!) } }] })
    .select("name role tenantId")
    .lean();
  const nameOf = new Map(logins.map((u) => [u._id.toString(), u.name]));
  const onStaff = new Set(posts.map((p) => p.userId!.toString()));
  return [
    ...posts
      .filter((p) => p.status !== "inactive" && nameOf.has(p.userId!.toString()))
      .map((p) => ({ side: p.tenantId.toString(), userId: p.userId!.toString(), name: nameOf.get(p.userId!.toString())!, role: p.role as DeskRole })),
    ...logins.flatMap((u) => (isDesk(u.role) && !onStaff.has(u._id.toString()) ? [{ side: String(u.tenantId), userId: u._id.toString(), name: u.name, role: u.role }] : [])),
  ];
}

/** Who sits at the desk for one medium: its own, or the school's others of that kind when it has none (one office for both mediums). */
const deskOf = (seats: Seat[], side: string): Seat[] =>
  DESK_ROLES.flatMap((role) => {
    const all = seats.filter((s) => s.role === role);
    const own = all.filter((s) => s.side === side);
    return own.length > 0 ? own : all;
  });

// ---- What a person of the school is to the parents -------------------------------------------------------------------------------------
export interface Standing {
  /** The admin and the principal: every parent. */
  all: boolean;
  /** The mediums whose parents they serve from the reception or the accounts. */
  desk: Set<string>;
  /** The classes (or sections) they are the class teacher of this year, in any medium. */
  classes: { side: string; classId: Types.ObjectId; sectionId: Types.ObjectId | null }[];
}

export async function standingOf(me: Pick<ChatCaller, "userId" | "role">, school: ChatSchool): Promise<Standing> {
  if (runsSchool(me.role)) return { all: true, desk: new Set(), classes: [] };
  const [seats, classes] = await Promise.all([
    seatsOf(school),
    Promise.all(
      school.records.map(async (side) => {
        const teacher = await teacherOfUser(side.toString(), me.userId);
        return teacher ? (await classTeacherUnits(side.toString(), teacher._id)).map((u) => ({ side: side.toString(), ...u })) : [];
      })
    ),
  ]);
  const sides = school.records.map(String).filter((side) => deskOf(seats, side).some((s) => s.userId === me.userId));
  return { all: false, desk: new Set(sides), classes: classes.flat() };
}

/** null: may write to this parent. Otherwise why not. */
function closedToMe(me: ChatCaller, mine: Standing, parent: Login, card: ParentCard | undefined): string | null {
  if (!isOpen(parent)) return READ_ONLY.loginClosed;
  if (!parent.chatAt) return READ_ONLY.notOnChat;
  if (!card || card.children.length === 0) return READ_ONLY.childLeft;
  const side = card.side.toString();
  if (mine.all || mine.desk.has(side)) return null;
  const held = new Set(mine.classes.map((u) => unitKey(u.side, u.classId, u.sectionId)));
  if (card.children.some((c) => c.place && held.has(unitKey(side, c.place.classId, c.place.sectionId)))) return null;
  return me.role === "teacher" ? READ_ONLY.otherClass : READ_ONLY.notTheirs;
}

/** Someone a parent may write to. */
export interface ParentContact {
  /** Their login; `teacher-<id>`, which no call accepts, for a class teacher who has no open login yet. */
  userId: string;
  reachable: boolean;
  name: string;
  role: "teacher" | DeskRole;
  roleLabel: string;
}

/** Whom this parent may write to: the class teacher of each child, then the reception, then the accounts. */
async function contactsOf(card: ParentCard, school: ChatSchool): Promise<ParentContact[]> {
  if (card.children.length === 0) return [];
  const [seats, yearId] = await Promise.all([seatsOf(school), AcademicYearService.activeYearId(card.side)]);
  const units = card.children.flatMap((c) => (c.place ? [{ classId: new Types.ObjectId(c.place.classId), sectionId: c.place.sectionId ? new Types.ObjectId(c.place.sectionId) : null }] : []));
  const heads = yearId && units.length > 0 ? await ClassTeacher.find({ tenantId: card.side, academicYearId: yearId, $or: units }).select("classId sectionId teacherId").lean() : [];
  const teachers = await Teacher.find({ tenantId: card.side, _id: { $in: heads.map((h) => h.teacherId) }, isActive: true }).select("name userId").lean();
  const open = new Set((await User.find({ ...staffLogins(school), _id: { $in: teachers.flatMap((t) => t.userId ?? []) } }).select("_id").lean()).map((u) => u._id.toString()));

  const contacts: ParentContact[] = teachers.map((t) => {
    const classes = new Set(heads.filter((h) => h.teacherId.equals(t._id)).map((h) => unitKey(card.side, h.classId, h.sectionId)));
    const children = card.children.filter((c) => c.place && classes.has(unitKey(card.side, c.place.classId, c.place.sectionId)));
    const login = t.userId?.toString() ?? "";
    const reachable = open.has(login);
    return { userId: reachable ? login : `teacher-${t._id.toString()}`, reachable, name: t.name, role: "teacher", roleLabel: `${namesOf(children.map((c) => c.firstName))}'s class teacher` };
  });
  for (const seat of deskOf(seats, card.side.toString())) {
    // The class teacher who also keeps the accounts is listed once.
    if (contacts.some((c) => c.userId === seat.userId)) continue;
    contacts.push({ userId: seat.userId, reachable: true, name: seat.name, role: seat.role, roleLabel: roleWord(seat.role) });
  }
  return contacts;
}

// ---- The answer ------------------------------------------------------------------------------------------------------------------------
/** What another person is to the one who asks, before any block. */
interface Stand {
  userId: string;
  name: string;
  role: string;
  /** Who they are in words: "Accountant", "Parent of Asha Verma (Class 5A)", "Asha's class teacher". */
  roleLabel: string;
  /** null: a message may be sent now. Otherwise why the conversation can only be read. */
  closed: string | null;
}

export interface ChatStand extends Stand {
  /** I blocked them, and may take that back. */
  blocked: boolean;
  /** False for the admin and the principal. */
  canBlock: boolean;
}

/**
 * What each of these logins of the school is to me. `wroteToMe`: the ones who have already written to me (the admin whom a parent may answer).
 * Two parents are nobody to each other, so they are left out.
 */
async function byTheRule(me: ChatCaller, school: ChatSchool, others: Login[], wroteToMe: ReadonlySet<string>): Promise<Stand[]> {
  const staff = others.filter((u) => u.role !== "parent");
  const base = (u: Login) => ({ userId: u._id.toString(), name: u.name, role: u.role as string, roleLabel: u.roleLabel ?? roleWord(u.role) });

  if (me.role === "parent") {
    const contacts = await contactsOfParent(me, school);
    const byLogin = new Map(contacts.map((c) => [c.userId, c]));
    return staff.map((u) => {
      const contact = byLogin.get(u._id.toString());
      if (contact) return { ...base(u), name: contact.name, role: contact.role, roleLabel: contact.roleLabel, closed: null };
      if (!isOpen(u)) return { ...base(u), closed: READ_ONLY.loginClosed };
      if (runsSchool(u.role)) return { ...base(u), closed: wroteToMe.has(u._id.toString()) ? null : READ_ONLY.notTheirs };
      return { ...base(u), closed: u.role === "teacher" ? READ_ONLY.otherTeacher : READ_ONLY.notTheirs };
    });
  }

  const parents = others.filter((u) => u.role === "parent");
  const [cards, mine] = parents.length > 0 ? await Promise.all([parentCards(parents), standingOf(me, school)]) : [new Map<string, ParentCard>(), null];
  return [
    ...staff.map((u) => ({ ...base(u), closed: isOpen(u) ? null : READ_ONLY.loginClosed })),
    ...parents.map((u) => {
      const card = cards.get(u._id.toString());
      return { ...base(u), name: card?.name ?? u.name, roleLabel: parentLabel(card), closed: closedToMe(me, mine!, u, card) };
    }),
  ];
}

/** The chats closed around me: whom I blocked, who blocked me, and whose chat the school has stopped. */
interface Blocks {
  mine: Set<string>;
  onMe: Set<string>;
  stopped: Set<string>;
}

async function blocksAround(me: string, school: ChatSchool): Promise<Blocks> {
  const id = new Types.ObjectId(me);
  const rows = await ChatBlock.find({ tenantId: school.root, $or: [{ by: id }, { who: id }, { by: null }] }).select("by who").lean();
  const blocks: Blocks = { mine: new Set(), onMe: new Set(), stopped: new Set() };
  for (const { by, who } of rows) {
    if (!by) blocks.stopped.add(who.toString());
    else if (by.equals(id)) blocks.mine.add(who.toString());
    else blocks.onMe.add(by.toString());
  }
  return blocks;
}

function afterBlocks(stand: Stand, me: ChatCaller, blocks: Blocks): ChatStand {
  const iRun = runsSchool(me.role);
  const theyRun = runsSchool(stand.role);
  const blocked = !theyRun && blocks.mine.has(stand.userId);
  const why = (): string | null => {
    if (blocked) return READ_ONLY.blocked;
    // Somebody blocked before they became the principal is not blocked as the principal.
    if (!iRun && blocks.onMe.has(stand.userId)) return READ_ONLY.notTaking;
    // What the school has stopped goes on with the admin and the principal.
    if (iRun || theyRun) return null;
    if (blocks.stopped.has(me.userId)) return READ_ONLY.stopped;
    return blocks.stopped.has(stand.userId) ? READ_ONLY.notTaking : null;
  };
  return { ...stand, closed: stand.closed ?? why(), blocked, canBlock: !theyRun };
}

/** What each of these logins is to me now: the rule, then the blocks. */
export async function standsOf(me: ChatCaller, school: ChatSchool, others: Login[], wroteToMe: ReadonlySet<string>): Promise<ChatStand[]> {
  const [stands, blocks] = await Promise.all([byTheRule(me, school, others, wroteToMe), blocksAround(me.userId, school)]);
  return stands.map((stand) => afterBlocks(stand, me, blocks));
}

const myCard = async (userId: string): Promise<ParentCard | undefined> => {
  const login = await User.findById(userId).select(LOGIN_FIELDS).lean();
  return login ? (await parentCards([login])).get(userId) : undefined;
};

/** Whom the signed-in parent may write to. */
export async function contactsOfParent(me: ChatCaller, school: ChatSchool): Promise<ParentContact[]> {
  const card = await myCard(me.userId);
  return card ? contactsOf(card, school) : [];
}

const HEX_ID = /^[a-f\d]{24}$/;

/**
 * One other person of the school to me, or null for nobody: another school's, another parent, oneself, or someone I may not write to and never
 * had a conversation with.
 */
export async function standOf(me: ChatCaller, otherId: string): Promise<ChatStand | null> {
  // `isValid` also takes any 12 characters, and the raw text is what `pair` is made of: only the id's own spelling is a person.
  if (!HEX_ID.test(otherId) || otherId === me.userId) return null;
  const school = await chatSchoolOf(me.tenantId);
  const other = await User.findOne({ _id: new Types.ObjectId(otherId), tenantId: { $in: school.records }, role: { $in: CHAT_ROLES } }).select(LOGIN_FIELDS).lean();
  if (!other) return null;
  const conversation = { tenantId: school.root, pair: pairOf(me.userId, otherId) };
  const wrote = await ChatMessage.exists({ ...conversation, fromId: other._id });
  const [stand] = await byTheRule(me, school, [other], new Set(wrote ? [otherId] : []));
  if (!stand) return null;
  // Asked before the blocks: somebody I blocked is still there for me, or I could never unblock them.
  if (stand.closed && !wrote && !(await ChatMessage.exists(conversation))) return null;
  return afterBlocks(stand, me, await blocksAround(me.userId, school));
}

/** How the other person sees my name in a notification: a parent's with their children, as a teacher knows forty parents by the child. */
export async function nameForOther(me: ChatCaller): Promise<string> {
  if (me.role !== "parent") return (await User.findById(me.userId).select("name").lean())?.name ?? "Someone";
  const card = await myCard(me.userId);
  return card ? `${card.name} (parent of ${namesOf(card.children.map((c) => c.firstName))})` : "A parent";
}
