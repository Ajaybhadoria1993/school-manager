import PDFDocument from "pdfkit";

/**
 * The small set of tools every invoice of the school is drawn with (fee receipt, fee bill, salary slip, expense voucher, reports): an A4 page, the
 * school's name on top, rows of "label: value", a table, a total and a line of words. The standard fonts have no rupee sign, so money is written
 * "Rs. 5,000".
 */
export type Pdf = InstanceType<typeof PDFDocument>;

export interface PdfSchool {
  name: string;
  /** One line, already put together ("12 MG Road, Bhopal, Madhya Pradesh 462001"); may be empty. */
  address: string;
}

const MARGIN = 40;
const INK = "#1f2937";
const MUTED = "#6b7280";
const LINE = "#d1d5db";
const BAND = "#f3f4f6";

/** Runs `draw` on a fresh A4 page and gives the finished PDF. */
export function pdfBuffer(title: string, draw: (doc: Pdf) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: MARGIN, info: { Title: title, Producer: "EduShiksha" } });
    const parts: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => parts.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(parts)));
    doc.on("error", reject);
    try {
      draw(doc);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

/** "Rs. 1,25,000" (Indian grouping, whole rupees; paise only when there are some). */
export function rs(amount: number): string {
  const fixed = Math.abs(amount).toFixed(2);
  const [whole, paise] = fixed.split(".");
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3);
  const grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${last3}` : last3;
  return `${amount < 0 ? "-" : ""}Rs. ${grouped}${paise === "00" ? "" : `.${paise}`}`;
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function below1000(n: number): string {
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const tail = rest < 20 ? ONES[rest] : `${TENS[Math.floor(rest / 10)]}${rest % 10 ? ` ${ONES[rest % 10]}` : ""}`;
  return [hundred ? `${ONES[hundred]} Hundred` : "", tail].filter(Boolean).join(" ");
}

/** 125000 -> "One Lakh Twenty Five Thousand Rupees Only" (Indian words; whole rupees, paise said when there are some). */
export function rupeesInWords(amount: number): string {
  const total = Math.round(Math.abs(amount) * 100);
  const whole = Math.floor(total / 100);
  const paise = total % 100;
  if (whole === 0 && paise === 0) return "Zero Rupees Only";
  const parts: string[] = [];
  const crore = Math.floor(whole / 10_000_000);
  const lakh = Math.floor((whole % 10_000_000) / 100_000);
  const thousand = Math.floor((whole % 100_000) / 1000);
  const rest = whole % 1000;
  if (crore) parts.push(`${below1000(crore)} Crore`);
  if (lakh) parts.push(`${below1000(lakh)} Lakh`);
  if (thousand) parts.push(`${below1000(thousand)} Thousand`);
  if (rest) parts.push(below1000(rest));
  const rupees = parts.length ? `${parts.join(" ")} ${whole === 1 ? "Rupee" : "Rupees"}` : "";
  const paiseText = paise ? `${below1000(paise)} ${paise === 1 ? "Paisa" : "Paise"}` : "";
  return `${[rupees, paiseText].filter(Boolean).join(" and ")} Only`;
}

/** "2026-12-07" -> "7 Dec 2026"; a Date works too. */
export function pdfDay(day: string | Date | null | undefined): string {
  if (!day) return "";
  const text = typeof day === "string" ? day.slice(0, 10) : day.toISOString().slice(0, 10);
  const [y, m, d] = text.split("-").map(Number);
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** The school's name, its address, then the title of the paper and a rule under it. */
export function letterhead(doc: Pdf, school: PdfSchool, title: string, number?: string) {
  doc.fillColor(INK).font("Helvetica-Bold").fontSize(16).text(school.name, MARGIN, MARGIN, { align: "center" });
  if (school.address) doc.font("Helvetica").fontSize(9).fillColor(MUTED).text(school.address, { align: "center" });
  doc.moveDown(0.6);
  const y = doc.y;
  doc.moveTo(MARGIN, y).lineTo(doc.page.width - MARGIN, y).strokeColor(LINE).stroke();
  doc.moveDown(0.6);
  doc.font("Helvetica-Bold").fontSize(13).fillColor(INK).text(title.toUpperCase(), { align: "center" });
  if (number) doc.font("Helvetica").fontSize(10).fillColor(MUTED).text(number, { align: "center" });
  doc.moveDown(0.8);
}

/** Two columns of "label  value" lines. */
export function pairs(doc: Pdf, rows: [string, string][], columns = 2) {
  const width = doc.page.width - MARGIN * 2;
  const colWidth = width / columns;
  const startY = doc.y;
  const perColumn = Math.ceil(rows.length / columns);
  let bottom = startY;
  for (let c = 0; c < columns; c++) {
    let y = startY;
    for (const [label, value] of rows.slice(c * perColumn, (c + 1) * perColumn)) {
      doc.font("Helvetica").fontSize(8.5).fillColor(MUTED).text(label, MARGIN + c * colWidth, y, { width: colWidth - 10 });
      y = doc.y;
      doc.font("Helvetica-Bold").fontSize(10).fillColor(INK).text(value || "-", MARGIN + c * colWidth, y, { width: colWidth - 10 });
      y = doc.y + 4;
    }
    bottom = Math.max(bottom, y);
  }
  doc.x = MARGIN;
  doc.y = bottom + 4;
}

export interface Column {
  label: string;
  /** Share of the table's width. */
  weight: number;
  align?: "left" | "right";
}

/** A table with a shaded heading; a page break repeats nothing (an invoice is one page; a report may run on). */
export function table(doc: Pdf, columns: Column[], rows: string[][], foot?: string[]) {
  const width = doc.page.width - MARGIN * 2;
  const sum = columns.reduce((s, c) => s + c.weight, 0);
  const widths = columns.map((c) => (c.weight / sum) * width);
  const draw = (cells: string[], bold: boolean, shade: boolean) => {
    const heights = cells.map((cell, i) => doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(9).heightOfString(cell, { width: widths[i] - 8 }));
    const h = Math.max(...heights) + 8;
    if (doc.y + h > doc.page.height - MARGIN - 20) doc.addPage();
    const y = doc.y;
    if (shade) doc.rect(MARGIN, y, width, h).fill(BAND);
    let x = MARGIN;
    cells.forEach((cell, i) => {
      doc.fillColor(INK).font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(9).text(cell, x + 4, y + 4, { width: widths[i] - 8, align: columns[i].align ?? "left" });
      x += widths[i];
    });
    doc.moveTo(MARGIN, y + h).lineTo(MARGIN + width, y + h).strokeColor(LINE).stroke();
    doc.x = MARGIN;
    doc.y = y + h;
  };
  draw(columns.map((c) => c.label), true, true);
  for (const row of rows) draw(row, false, false);
  if (foot) draw(foot, true, true);
  doc.moveDown(0.6);
}

/** A line of words (amount in words, a note); `muted` for a small grey one. */
export function note(doc: Pdf, text: string, muted = false) {
  doc.x = MARGIN;
  doc.font(muted ? "Helvetica" : "Helvetica-Bold").fontSize(muted ? 8.5 : 10).fillColor(muted ? MUTED : INK).text(text, MARGIN, doc.y, { width: doc.page.width - MARGIN * 2 });
  doc.moveDown(0.4);
}

/** The bottom of an invoice: who made it, and a signature line. */
export function signature(doc: Pdf, left: string, right: string) {
  doc.moveDown(2);
  const y = doc.y;
  const width = doc.page.width - MARGIN * 2;
  doc.moveTo(MARGIN, y).lineTo(MARGIN + width / 3, y).strokeColor(LINE).stroke();
  doc.moveTo(MARGIN + (width * 2) / 3, y).lineTo(MARGIN + width, y).strokeColor(LINE).stroke();
  doc.font("Helvetica").fontSize(8.5).fillColor(MUTED).text(left, MARGIN, y + 3, { width: width / 3 });
  doc.text(right, MARGIN + (width * 2) / 3, y + 3, { width: width / 3, align: "right" });
}

/** A red stamp at the right of the title line, under the rule ("CANCELLED"). The writing position is left where it was. */
export function stamp(doc: Pdf, text: string) {
  const { x, y } = doc;
  doc.save().fillColor("#dc2626").font("Helvetica-Bold").fontSize(16).text(text, MARGIN, y - 36, { align: "right", width: doc.page.width - MARGIN * 2, lineBreak: false }).restore();
  doc.x = x;
  doc.y = y;
}
