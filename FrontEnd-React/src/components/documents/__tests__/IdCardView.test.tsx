import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { IdCard } from "../../../types";
import { IdCardView } from "../IdCardView";

const CARD = {
  school: { name: "Demo Public School", logoUrl: null, address: "45 Vijay Nagar, Indore 452010", phone: "8602911113" },
  year: { name: "2026-2027", endDate: "2027-03-31" },
  student: { id: "s1", name: "Aarav Verma", classLabel: "Nursery", rollNumber: 1, admissionNumber: "ADM-1", dateOfBirth: "2021-05-04", bloodGroup: null, photo: null, address: "12 MG Road" },
  guardian: null,
} as unknown as IdCard;

afterEach(cleanup);

describe("the back of an ID card", () => {
  // 2026-12-17: the code was laid over the text, and hid the end of the school's address.
  it("puts the QR code among the text, ahead of it, so the lines wrap beside it", () => {
    render(<IdCardView card={CARD} />);
    const back = screen.getByRole("article", { name: "Back" });
    const code = within(back).getByRole("img", { name: "QR code of ADM-1" });
    const address = within(back).getByText(/45 Vijay Nagar/);
    expect(code.parentElement).toBe(address.parentElement);
    expect(code.compareDocumentPosition(address) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
