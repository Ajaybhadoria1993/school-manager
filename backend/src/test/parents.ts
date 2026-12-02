import { TokenService } from "../main/auth/services/token.service";
import { ALL_TENANTS } from "../main/tenants/plugins/tenantScope";
import { Guardian } from "../main/students/models/Guardian";
import { User } from "../main/users/models/User";
import { generateToken, hashPassword } from "../utils/authUtils";

/**
 * A parent who can call the parent API, without the sign-in by mobile number and code (that has its own tests: parentOtp.test.ts): the
 * guardian's account and an app session, made directly.
 */
export async function parentOf(guardianId: string): Promise<{ userId: string; token: string }> {
  const guardian = await Guardian.findById(guardianId).setOptions(ALL_TENANTS).lean();
  if (!guardian) throw new Error(`No guardian ${guardianId}`);
  const user = await User.create({
    name: guardian.name,
    ...(guardian.mobile ? { phone: guardian.mobile } : {}),
    passwordHash: await hashPassword(generateToken()),
    role: "parent",
    tenantId: guardian.tenantId,
  });
  await Guardian.updateOne({ _id: guardian._id, tenantId: guardian.tenantId }, { $set: { userId: user._id } });
  const { accessToken } = await TokenService.issueTokenPair(user, { platform: "android" });
  return { userId: user._id.toString(), token: accessToken };
}
