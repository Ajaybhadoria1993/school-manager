import { describe, expect, it } from "vitest";
import { letterhead, pdfBuffer, pdfDay, rs, rupeesInWords, stamp, table } from "../pdfKit";

describe("money in the papers", () => {
  it("writes rupees with Indian grouping and no rupee sign (the PDF fonts have none)", () => {
    expect(rs(0)).toBe("Rs. 0");
    expect(rs(999)).toBe("Rs. 999");
    expect(rs(5000)).toBe("Rs. 5,000");
    expect(rs(125000)).toBe("Rs. 1,25,000");
    expect(rs(12345678)).toBe("Rs. 1,23,45,678");
    expect(rs(1234.5)).toBe("Rs. 1,234.50");
    expect(rs(-250)).toBe("-Rs. 250");
  });

  it("says an amount in Indian words", () => {
    expect(rupeesInWords(0)).toBe("Zero Rupees Only");
    expect(rupeesInWords(5000)).toBe("Five Thousand Rupees Only");
    expect(rupeesInWords(125000)).toBe("One Lakh Twenty Five Thousand Rupees Only");
    expect(rupeesInWords(21)).toBe("Twenty One Rupees Only");
    // One rupee, one paisa (QA 2026-12-12): not "One Rupees".
    expect(rupeesInWords(1)).toBe("One Rupee Only");
    expect(rupeesInWords(1.01)).toBe("One Rupee and One Paisa Only");
    expect(rupeesInWords(0.01)).toBe("One Paisa Only");
    expect(rupeesInWords(101)).toBe("One Hundred One Rupees Only");
    expect(rupeesInWords(100)).toBe("One Hundred Rupees Only");
    expect(rupeesInWords(10000000)).toBe("One Crore Rupees Only");
    expect(rupeesInWords(1500.5)).toBe("One Thousand Five Hundred Rupees and Fifty Paise Only");
  });

  it("writes a day short", () => {
    expect(pdfDay("2026-12-07")).toBe("7 Dec 2026");
    expect(pdfDay(new Date("2027-03-01T00:00:00Z"))).toBe("1 Mar 2027");
    expect(pdfDay(null)).toBe("");
  });
});

describe("a paper", () => {
  it("is a real PDF, and a long table runs on to a second page", async () => {
    const pdf = await pdfBuffer("Test", (doc) => {
      letterhead(doc, { name: "Sunrise Public School", address: "12 MG Road, Bhopal" }, "Report", "No. 1");
      table(
        doc,
        [
          { label: "Name", weight: 3 },
          { label: "Amount", weight: 1, align: "right" },
        ],
        Array.from({ length: 120 }, (_, i) => [`Line ${i}`, rs(i * 100)]),
        ["Total", rs(1)]
      );
    });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect((pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(1);
  });
});

describe("a stamp", () => {
  it("leaves the writing position where it was, so what follows is not drawn over the heading", async () => {
    let before = 0;
    let after = 0;
    await pdfBuffer("Test", (doc) => {
      letterhead(doc, { name: "Sunrise", address: "" }, "Fee receipt", "No. 1");
      before = doc.y;
      stamp(doc, "CANCELLED");
      after = doc.y;
    });
    expect(after).toBe(before);
  });
});
