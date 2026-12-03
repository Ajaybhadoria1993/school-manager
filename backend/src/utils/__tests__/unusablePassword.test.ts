import { describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { comparePassword, hashPassword, hashUnusablePassword } from "../authUtils";

/**
 * A login nobody can sign in to with a password (a parent's account, a teacher's before the invitation is opened) still needs a hash in the
 * `passwordHash` field. It is the hash of a random 256-bit value that is thrown away, so no cost setting makes it safer; at 12 rounds it only
 * cost every first parent sign-in and every new teacher login about a second and a half of CPU, which stalls every other request meanwhile.
 */
describe("a password nobody knows", () => {
  it("is cheap to make: the lowest cost bcrypt allows here, not the real passwords' cost", async () => {
    const hash = await hashUnusablePassword();
    expect(bcrypt.getRounds(hash)).toBeLessThanOrEqual(bcrypt.getRounds(await hashPassword("Real@Pass1")));
    expect(bcrypt.getRounds(hash)).toBe(4);
  });

  it("opens with nothing: not an empty string, not a guess, not another unusable hash's secret", async () => {
    const a = await hashUnusablePassword();
    const b = await hashUnusablePassword();
    expect(a).not.toBe(b);
    for (const guess of ["", "password", "Admin@123", "undefined", "null"]) expect(await comparePassword(guess, a)).toBe(false);
  });
});
