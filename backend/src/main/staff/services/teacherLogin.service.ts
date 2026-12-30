import { signOutNow } from "../../../realtime/socket";
import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { hashUnusablePassword } from "../../../utils/authUtils";
import { logger } from "../../../utils/logger";
import { isDuplicateKey } from "../../academics/services/shared";
import { LoginInviteService } from "../../auth/services/loginInvite.service";
import { TokenService } from "../../auth/services/token.service";
import { User, type UserRole } from "../../users/models/User";
import { emailIsLeftBehind, freeLeftEmail } from "./oneSchool";

/**
 * A teacher's (or staff member's) login as the list and their page show it. The password is never part of it. Since 2026-11-26 a new login is
 * the person's email (`username` null) and is `pending` until they open the invitation and choose a password; a login made before that has a
 * username (and may have an email too). `isActive` false: closed (they have left).
 */
export interface TeacherLoginDto {
  username: string | null;
  email: string | null;
  isActive: boolean;
  pending: boolean;
}

/** The details of a teacher that a login repeats (the login's name, phone and email follow the teacher's). */
export interface LoginDetails {
  name?: string;
  phone?: string | null;
  email?: string | null;
}

const emailTaken = () => {
  const message = "This email already has a login. Use another email, or leave it empty";
  return ApiError.conflict(message, "LOGIN_EMAIL_TAKEN", [{ path: "email", message }]);
};

const EMAIL_LOCKED = "Their password is set: the login email cannot be changed";

/** A duplicate the pre-check could not see (two requests at once), said the same way. */
function explain(err: unknown): unknown {
  return isDuplicateKey(err) ? emailTaken() : err;
}

/** Who a login is for. */
export interface LoginOptions {
  /** The login's role: a teacher's (the default) or a staff member's (Staff > Add staff, 2026-11-08). */
  role?: UserRole;
  /** A staff member's own title ("Librarian"), shown instead of the role's name. */
  roleLabel?: string | null;
}

/**
 * The sign-in account of a teacher or a staff member: a User made when the school gives the person a login and kept in step with them after
 * that (name, phone, email, and switched off when a teacher has left). Only a hash of the password is kept.
 */
export class TeacherLogin {
  /**
   * The email is nobody else's login (on the whole platform). `except` is the login being changed. `newFor` is the school making a new login:
   * an email left behind on the closed login of somebody who left another school is free for it (oneSchool.ts).
   */
  static async assertFree(email: string | null, except: Types.ObjectId | null = null, newFor: string | null = null): Promise<void> {
    if (!email || !(await User.exists({ email, ...(except ? { _id: { $ne: except } } : {}) }))) return;
    if (newFor && (await emailIsLeftBehind(newFor, email))) return;
    throw emailTaken();
  }

  /** A login whose email was taken by the person's next school (oneSchool.ts) has none: it is written again before an invitation goes. */
  static async hasNoEmail(userId: Types.ObjectId): Promise<boolean> {
    return !!(await User.exists({ _id: userId, email: null }));
  }

  /**
   * The login of a teacher or a staff member (2026-11-26): their email, and no password yet. It is `invitePending` until they open the
   * invitation (LoginInviteService.send, called by whoever made it) and choose their password; until then it cannot sign in. Returns its id.
   */
  static async createInvited(
    tenantId: string,
    person: { name: string; mobile: string | null; email: string; isActive: boolean },
    { role = "teacher", roleLabel }: LoginOptions = {}
  ): Promise<Types.ObjectId> {
    // A random password nobody knows stands in until they choose theirs (the field is required, and the login refuses a pending invite anyway).
    const passwordHash = await hashUnusablePassword();
    await freeLeftEmail(tenantId, person.email);
    try {
      const user = await User.create({
        name: person.name,
        email: person.email,
        ...(person.mobile ? { phone: person.mobile } : {}),
        passwordHash,
        role,
        ...(roleLabel ? { roleLabel } : {}),
        tenantId,
        isActive: person.isActive,
        invitePending: true,
      });
      return user._id;
    } catch (err) {
      throw explain(err);
    }
  }

  /** Takes the login away again (a teacher that could not be saved after it was made). */
  static async remove(userId: Types.ObjectId): Promise<void> {
    await User.deleteOne({ _id: userId });
  }

  /** The login of each of these users, by id. */
  static async byIds(ids: Types.ObjectId[]): Promise<Map<string, TeacherLoginDto>> {
    if (ids.length === 0) return new Map();
    const users = await User.find({ _id: { $in: ids } }).select("username email isActive invitePending").lean();
    return new Map(users.map((u) => [u._id.toString(), { username: u.username ?? null, email: u.email ?? null, isActive: u.isActive, pending: u.invitePending === true }]));
  }

  /**
   * Reset login (LoginResetService, 2026-12-01): the same login starts again on `email`, as if newly given: no password (a random one nobody
   * knows) and Pending until the invitation is opened. Its sessions end, links sent before stop working, and an older username is no way in any
   * more. The account stays, so everything kept against it stays the person's.
   */
  static async reset(userId: Types.ObjectId, email: string): Promise<void> {
    const passwordHash = await hashUnusablePassword();
    const now = new Date();
    try {
      await User.updateOne(
        { _id: userId },
        { $set: { email, passwordHash, passwordChangedAt: now, loginResetAt: now, invitePending: true }, $unset: { username: "", emailVerifiedAt: "" } }
      );
    } catch (err) {
      throw explain(err);
    }
    await LoginInviteService.cancel(userId);
    await TokenService.revokeAllForUser(userId);
    signOutNow(userId.toString(), "reset");
  }

  /** Ends every session of this account (refresh tokens go; older access tokens are refused from the next second) and its open connections. */
  static async signOut(userId: Types.ObjectId): Promise<void> {
    await User.updateOne({ _id: userId }, { $set: { passwordChangedAt: new Date() } });
    await TokenService.revokeAllForUser(userId);
    signOutNow(userId.toString());
  }

  /** On when the teacher teaches here, off when they have left. Switching it off ends their sessions and signs their open tabs out. */
  static async setActive(userId: Types.ObjectId | null | undefined, isActive: boolean): Promise<void> {
    if (!userId) return;
    await User.updateOne({ _id: userId }, { $set: { isActive } });
    if (!isActive) {
      await TokenService.revokeAllForUser(userId);
      signOutNow(userId.toString());
    }
  }

  /**
   * The email of a login may be taken away only when a username still opens it (an older login): a login that is its email needs one. Checked
   * before the teacher or the staff member is changed.
   */
  static async assertKeepsEmail(userId: Types.ObjectId | null | undefined, email: string | null | undefined): Promise<void> {
    if (!userId || email !== null) return;
    if (await User.exists({ _id: userId, username: { $type: "string" } })) return;
    const message = "Their login is this email: it cannot be left empty";
    throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "email", message }]);
  }

  /**
   * The email of a login can be changed only until its password is set (the owner's rule, 2026-11-30): while it is Pending a wrong address is
   * corrected, afterwards it stays. An older login with only a username may still be given its first email. `next`: the email asked for
   * (undefined: not asked); `current`: the person's email as their record has it (a form sends every box, so the same one is no change).
   * Checked before anything is changed.
   */
  static async assertEmailCanChange(userId: Types.ObjectId | null | undefined, next: string | null | undefined, current: string | null | undefined): Promise<void> {
    if (!userId || next === undefined || (next ?? null) === (current ?? null)) return;
    const login = await User.findById(userId).select("email invitePending").lean();
    if (!login?.email || login.invitePending || login.email === next) return;
    throw ApiError.conflict(EMAIL_LOCKED, "LOGIN_EMAIL_LOCKED", [{ path: "email", message: EMAIL_LOCKED }]);
  }

  /**
   * The login repeats the person's name, phone and email. An email changes only while the login has no password of its own (see
   * assertEmailCanChange): once it has one, its email is left as it is (also if the password was set between the check and now). A changed email
   * ends every link sent to the old one; a login still pending gets its invitation again, at the new address.
   */
  static async sync(userId: Types.ObjectId, details: LoginDetails, { resend = true }: { resend?: boolean } = {}): Promise<void> {
    const before = details.email !== undefined ? await User.findById(userId).select("email invitePending").lean() : null;
    if (before?.email && !before.invitePending) {
      const { email: _kept, ...rest } = details;
      await TeacherLogin.write(userId, rest);
      return;
    }
    await TeacherLogin.write(userId, details);
    if (!before || (before.email ?? null) === (details.email ?? null)) return;
    await LoginInviteService.cancel(userId);
    if (resend && before.invitePending && details.email) {
      await LoginInviteService.send(userId).catch((err) => logger.error("Failed to send a login invitation again after an email change", err));
    }
  }

  private static async write(userId: Types.ObjectId, details: LoginDetails): Promise<void> {
    const set: Record<string, unknown> = {};
    const unset: Record<string, ""> = {};
    if (details.name !== undefined) set.name = details.name;
    if (details.phone !== undefined) {
      if (details.phone) set.phone = details.phone;
      else unset.phone = "";
    }
    if (details.email !== undefined) {
      if (details.email) set.email = details.email;
      else unset.email = "";
    }
    const update = { ...(Object.keys(set).length > 0 ? { $set: set } : {}), ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}) };
    if (Object.keys(update).length === 0) return;
    try {
      await User.updateOne({ _id: userId }, update);
    } catch (err) {
      throw explain(err);
    }
  }
}
