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
  // 2026-12-27, owner: no QR code and no "If found, please return this card" line; the school's address and phone are there in full.
  it("has no QR code and no 'if found' line, and shows the school's address and phone", () => {
    render(<IdCardView card={CARD} />);
    const back = screen.getByRole("article", { name: "Back" });
    expect(within(back).queryByRole("img")).not.toBeInTheDocument();
    expect(back.querySelector("svg")).toBeNull();
    expect(back).not.toHaveTextContent(/if found/i);
    expect(within(back).getByText("45 Vijay Nagar, Indore 452010 · 8602911113")).toBeInTheDocument();
  });
});
