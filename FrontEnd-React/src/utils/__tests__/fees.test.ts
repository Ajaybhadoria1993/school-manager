import { describe, expect, it } from "vitest";
import { countWords, equalSplit, feeNameChoices, fieldErrorsOf, ordinal, planDates, rupees, rupeesInWords, whatsappLink } from "../fees";

describe("fee words and sums", () => {
  it("writes an amount in words, the Indian way, as a receipt does", () => {
    expect(rupeesInWords(0)).toBe("Rupees Zero Only");
    expect(rupeesInWords(7)).toBe("Rupees Seven Only");
    expect(rupeesInWords(115)).toBe("Rupees One Hundred Fifteen Only");
    expect(rupeesInWords(27600)).toBe("Rupees Twenty Seven Thousand Six Hundred Only");
    expect(rupeesInWords(1250000)).toBe("Rupees Twelve Lakh Fifty Thousand Only");
    expect(rupeesInWords(10000001)).toBe("Rupees One Crore One Only");
    expect(rupeesInWords(100.5)).toBe("Rupees One Hundred and Fifty Paise Only");
  });

  it("offers a fee the names known here first, then the usual ones, each once, without instalments or names other rows have", () => {
    const choices = feeNameChoices(["Abacus", "Instalment 1 of 4", "tuition fee", "Abacus"], ["Exam Fee"]);
    expect(choices.slice(0, 2)).toEqual(["Abacus", "tuition fee"]);
    expect(choices).toContain("Library fee");
    expect(choices.filter((n) => n.toLowerCase() === "tuition fee")).toHaveLength(1);
    expect(choices.some((n) => /^instalment/i.test(n))).toBe(false);
    expect(choices.some((n) => n.toLowerCase() === "exam fee")).toBe(false);
  });

  it("makes a WhatsApp link to a parent's number with the message written", () => {
    expect(whatsappLink("9876543210", "Fee ₹100 due & pending")).toBe("https://wa.me/919876543210?text=Fee%20%E2%82%B9100%20due%20%26%20pending");
  });

  it("writes rupees the Indian way, with paise only when there are some", () => {
    expect(rupees(1234567)).toBe("₹12,34,567");
    expect(rupees(33.3)).toBe("₹33.30");
  });

  it("splits an amount into equal whole rupees, the last taking what is left over (as the server does)", () => {
    expect(equalSplit(20000, 4)).toEqual([5000, 5000, 5000, 5000]);
    expect(equalSplit(21001, 4)).toEqual([5250, 5250, 5250, 5251]);
    expect(equalSplit(100.5, 4)).toEqual([25, 25, 25, 25.5]);
    expect(equalSplit(1, 3)).toEqual([0.33, 0.33, 0.34]);
  });

  it("gives the due dates of a way of paying: the 10th of the first month of each period of the session", () => {
    const dates = (type: "monthly" | "quarterly" | "half_yearly" | "once") => planDates(type, "2026-04-01", "2027-03-31");
    expect(dates("monthly")).toHaveLength(12);
    expect(dates("monthly")[11]).toBe("2027-03-10");
    expect(dates("quarterly")).toEqual(["2026-04-10", "2026-07-10", "2026-10-10", "2027-01-10"]);
    expect(dates("half_yearly")).toEqual(["2026-04-10", "2026-10-10"]);
    expect(dates("once")).toEqual(["2026-04-10"]);
    // A session that starts after the 10th, or is shorter than a year, keeps every date inside it.
    expect(planDates("quarterly", "2026-06-15", "2027-02-28")).toEqual(["2026-06-15", "2026-09-10", "2026-12-10"]);
  });

  it("counts, numbers and reads the server's word about each box", () => {
    expect([1, 2, 3, 4, 11, 12].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th"]);
    expect(countWords(1, "class", "classes")).toBe("1 class");
    expect(countWords(2, "student")).toBe("2 students");
    expect(fieldErrorsOf("x", () => ({ details: [{ path: "name", message: "A" }, { path: "name", message: "B" }] }))).toEqual({ name: "A" });
  });
});
