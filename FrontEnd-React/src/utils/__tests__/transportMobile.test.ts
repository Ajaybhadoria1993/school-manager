import { describe, expect, it } from "vitest";
import { mobileDigits, mobileProblem } from "../transport";

describe("a driver's mobile number: 10 digits, starting with 6, 7, 8 or 9", () => {
  it("keeps only digits, at most 10", () => {
    expect(mobileDigits("98a76-543 210")).toBe("9876543210");
    expect(mobileDigits("98765432109999")).toBe("9876543210");
    expect(mobileDigits("")).toBe("");
  });

  it("a pasted +91 or 0 in front is read, not kept", () => {
    expect(mobileDigits("+91 98765 43210")).toBe("9876543210");
    expect(mobileDigits("919876543210")).toBe("9876543210");
    expect(mobileDigits("09876543210")).toBe("9876543210");
  });

  it("typing a number that begins with 91 is not cut", () => {
    expect(mobileDigits("91")).toBe("91");
    expect(mobileDigits("9198765432")).toBe("9198765432");
  });

  it("says what is wrong, in the words the server uses", () => {
    expect(mobileProblem("mobile number", "", true)).toBe("Enter the 10-digit mobile number");
    expect(mobileProblem("mobile number", "98765", true)).toBe("The mobile number is 10 digits, starting with 6, 7, 8 or 9");
    expect(mobileProblem("mobile number", "5876543210", true)).toBe("The mobile number is 10 digits, starting with 6, 7, 8 or 9");
    expect(mobileProblem("mobile number", "9876543210", true)).toBeUndefined();
    // Optional: empty is fine, a half-typed one is not.
    expect(mobileProblem("alternate number", "", false)).toBeUndefined();
    expect(mobileProblem("alternate number", "12345", false)).toBe("The alternate number is 10 digits, starting with 6, 7, 8 or 9");
  });
});
