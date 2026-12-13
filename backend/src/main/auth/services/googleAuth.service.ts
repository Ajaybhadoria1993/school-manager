import { ApiError } from "../../../utils/ApiError";
import { generateToken, hashPassword } from "../../../utils/authUtils";
import { publishChange } from "../../../realtime/socket";
import { Tenant } from "../../tenants/models/Tenant";
import { SCHOOL_EXISTS, createTenant, nameKeyOf } from "../../tenants/services/tenantFactory";
import { User } from "../../users/models/User";
import { AuthToken } from "../models/AuthToken";
import { assertTenantActive, buildSession, type SessionPayload } from "./auth.service";
import { verifyGoogleCredential } from "./googleIdentity";
import { TokenService, type SessionMeta } from "./token.service";

const NO_ACCOUNT = () =>
  ApiError.unauthorized("No account uses this Google email. Register your school first, or ask your school to add you.", "GOOGLE_NO_ACCOUNT");
const ALREADY_REGISTERED = () => ApiError.conflict("This email already has an account or a registration. Sign in instead.", "ALREADY_REGISTERED");

/**
 * "Sign in with Google" and "Sign up with Google". There is no separate Google account type: the verified Google email is matched
 * to the same User a password signs in, so roles, schools and permissions are unchanged.
 */
export class GoogleAuthService {
  static async login(credential: string, meta: SessionMeta): Promise<SessionPayload> {
    const { email } = await verifyGoogleCredential(credential);
    const user = await User.findOne({ email });
    // Parents have no website sign-in, the same as with a password.
    if (!user || user.role === "parent") throw NO_ACCOUNT();
    if (!user.isActive) {
      throw ApiError.forbidden("Your account has been disabled. Please contact your administrator.", "ACCOUNT_DISABLED");
    }
    await assertTenantActive(user.tenantId);

    const now = new Date();
    if (user.invitePending) {
      // Signing in with the invited Gmail proves the address as well as opening the emailed link would.
      await User.updateOne({ _id: user._id }, { $set: { emailVerifiedAt: now }, $unset: { invitePending: 1 } });
      await AuthToken.deleteMany({ userId: user._id, type: { $in: ["login_invite", "password_reset"] }, usedAt: null });
      await TokenService.revokeAllForUser(user._id);
      user.invitePending = undefined;
      user.emailVerifiedAt = now;
      publishChange({ tenantId: user.tenantId?.toString() ?? null, area: "staff" });
    }

    await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: now } });
    return buildSession(user, meta);
  }

  /** A new school and its administrator in one step: Google has already proved the address, so no email link is needed. */
  static async signup(credential: string, schoolName: string, meta: SessionMeta): Promise<SessionPayload> {
    const identity = await verifyGoogleCredential(credential);
    const { email } = identity;
    if (await Tenant.exists({ nameKey: nameKeyOf(schoolName) })) throw SCHOOL_EXISTS();
    const taken =
      (await User.exists({ email })) ||
      (await Tenant.exists({ contactEmail: email, approvalStatus: { $in: ["invited", "onboarding", "pending", "rejected"] } }));
    if (taken) throw ALREADY_REGISTERED();

    const name = identity.name.replace(/[<>]/g, "").trim().slice(0, 100) || email.split("@")[0];
    const tenant = await createTenant({ name: schoolName, contactEmail: email, approvalStatus: "onboarding", source: "signup" });
    // MongoDB has no multi-document transaction here, so if a later step fails we undo by hand.
    let createdUserId: unknown = null;
    try {
      const user = await User.create({
        name,
        email,
        // A password nobody knows: "Forgot password" sets one if they ever want to sign in without Google.
        passwordHash: await hashPassword(generateToken()),
        role: "school_admin",
        tenantId: tenant._id,
        isActive: true,
        emailVerifiedAt: new Date(),
      });
      createdUserId = user._id;
      // A sign-up link asked for earlier with this email is no longer needed.
      await AuthToken.deleteMany({ type: "school_signup", email, usedAt: null });
      return await buildSession(user, meta);
    } catch (err) {
      if (createdUserId) await User.deleteOne({ _id: createdUserId });
      await Tenant.deleteOne({ _id: tenant._id });
      if ((err as { code?: number }).code === 11000) throw ALREADY_REGISTERED();
      throw err;
    }
  }
}
