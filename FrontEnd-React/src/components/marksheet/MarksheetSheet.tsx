import { Fragment, type CSSProperties } from "react";
import { API_URL } from "../../redux/api/baseQueryWithReauth";
import type { MarksheetLetterhead, MarksheetSchool, MarksheetTemplateBody, StudentFieldKey } from "../../types";
import { divisionOf, sampleSheet } from "../../utils/marksheet";
import "./marksheet.css";

// eslint-disable-next-line react-refresh/only-export-components
export const SAMPLE: Record<StudentFieldKey, string> = {
  name: "Aarav Sharma",
  fatherName: "Rakesh Sharma",
  motherName: "Sunita Sharma",
  className: "5",
  section: "A",
  dateOfBirth: "14 May 2016",
  rollNumber: "12",
  admissionNumber: "A-0124",
  formNumber: "F-57",
  address: "Circular Road, Shivpuri",
  custom: "",
};

/** The faint marks behind the paper: the school's logo in the middle, its name over and over. */
export function Watermarks({ head, school }: { head: MarksheetLetterhead; school: MarksheetSchool }) {
  const name = head.name || school.name;
  return (
    <>
      {head.watermarkName && (
        <div className="ms-mark-name" aria-hidden>
          {Array.from({ length: 30 }, (_, i) => (
            <p key={i}>{Array(6).fill(name).join("   ")}</p>
          ))}
        </div>
      )}
      {head.watermarkLogo && school.logoUrl && <img className="ms-mark-logo" src={`${API_URL}${school.logoUrl}`} alt="" />}
    </>
  );
}

/**
 * One marksheet on an A4 page: the header and footer of the school, and the template's own middle. Filled with a sample child, or `blank` to be
 * printed and filled by hand.
 */
export function MarksheetSheet({ school, letterhead: h, template: t, boardLogo, blank = false }: { school: MarksheetSchool; letterhead: MarksheetLetterhead; template: MarksheetTemplateBody; boardLogo?: string | null; blank?: boolean }) {
  const sheet = sampleSheet(t, blank);
  /** What is worked out for a child: left empty on the blank sheet. */
  const got = (worked: string | number) => (blank ? "" : worked);
  const marks = sheet.lines.length > 0;
  const contact = [h.email ?? school.email, h.phone ?? school.phone].filter(Boolean).join("  |  ");
  const topLine = h.topLine ?? school.topLine;
  const address = h.address ?? school.address;
  const weighted = sheet.groups.some((g) => g.counts < 100);
  const totalLine = marks ? t.summary.find((l) => l.key === "total") : undefined;
  const value = {
    percentage: `${sheet.percent}%`,
    grade: "A2",
    division: divisionOf(sheet.percent),
    rank: "3",
    attendance: "92%",
    result: "Class 6",
    remark: "Good work, keep it up.",
    custom: "",
  };
  // The total has its own table; a percentage or a division of no marks is not a line.
  const rows = t.summary
    .filter((l) => l.key !== "total" && (marks || (l.key !== "percentage" && l.key !== "division")))
    .map((l) => ({ label: l.label, value: got(value[l.key as keyof typeof value]) }));
  const perRow = t.summaryPairs ? 2 : 1;
  const hasMax = sheet.columns.some((c) => c.max !== null);
  const totalColumn = t.totalColumn !== null && marks;
  const width = 1 + t.columns.length + (totalColumn ? 1 : 0);

  const line = (l: { label: string; cells: string[]; total: string }, key: string) => (
    <tr key={key}>
      <th scope="row">{l.label}</th>
      {l.cells.map((cell, col) => (
        <td key={col}>{cell}</td>
      ))}
      {totalColumn && <td>{l.total}</td>}
    </tr>
  );
  const added = (label: string, cells: (string | number)[], last: string | number, key: string) => (
    <tr key={key} className="ms-total">
      <th scope="row">{label}</th>
      {cells.map((cell, col) => (
        <td key={col}>{cell}</td>
      ))}
      {totalColumn && <td>{last}</td>}
    </tr>
  );

  return (
    <article
      className={`marksheet ms-${h.layout} ms-${h.textSize} ms-fields-${h.fieldStyle}`}
      style={{ "--ms-color": h.color, "--ms-title": h.titleColor ?? h.color } as CSSProperties}
      aria-label="Marksheet preview"
    >
      <Watermarks head={h} school={school} />
      <header className="ms-head">
        {h.showLogo && school.logoUrl && <img className="ms-logo" src={`${API_URL}${school.logoUrl}`} alt="" />}
        <div className="ms-school">
          {topLine && <p>{topLine}</p>}
          <h1>{h.name ?? school.name}</h1>
          {address && <p>{address}</p>}
          {contact && <p>{contact}</p>}
        </div>
        {boardLogo && <img className="ms-logo" src={boardLogo} alt="" />}
      </header>
      {h.showSession && school.session && <p className="ms-session">Session - {school.session}</p>}
      {h.title && <h2>{h.title}</h2>}

      <div className="ms-fields">
        {t.studentFields.map((f, i) => (
          <div key={i} className={`ms-field ms-${f.size}`}>
            <span>{f.label} :</span>
            <span>{got(SAMPLE[f.key])}</span>
          </div>
        ))}
      </div>

      <table>
        <thead>
          {t.tableTitle && (
            <tr>
              <th colSpan={width}>{t.tableTitle}</th>
            </tr>
          )}
          <tr>
            <th scope="col" rowSpan={hasMax ? 2 : 1}>
              SUBJECT
            </th>
            {t.columns.map((c, i) => (
              <th key={i} scope="col">
                {c.label}
              </th>
            ))}
            {totalColumn && <th scope="col">{t.totalColumn}</th>}
          </tr>
          {hasMax && (
            <tr>
              {sheet.columns.map((c, i) => (
                <th key={i}>{c.max}</th>
              ))}
              {totalColumn && <th>{sheet.rowMax}</th>}
            </tr>
          )}
        </thead>
        <tbody>
          {sheet.lines.map((l, i) => line(l, `m${i}`))}
          {marks && t.totalRow !== null && added(t.totalRow, sheet.columns.map((c) => got(c.got)), got(sheet.grandGot), "total")}
          {marks && t.percentageRow !== null && added(t.percentageRow, sheet.percentages.map(got), got(sheet.grandPercentage), "percent")}
          {sheet.graded.map((l, i) => line(l, `g${i}`))}
          {h.signaturesInTable &&
            h.signatures.map((sign, i) => (
              <tr key={`s${i}`} className="ms-sign-row">
                <th scope="row">{sign}</th>
                {Array.from({ length: width - 1 }, (_, col) => (
                  <td key={col} />
                ))}
              </tr>
            ))}
        </tbody>
      </table>

      {totalLine && (
        <table className="ms-after ms-sums">
          <tbody>
            {weighted &&
              sheet.groups.map((g) => (
                <tr key={`a${g.counts}`}>
                  <th scope="row">Total marks of {g.labels.join(" + ")}</th>
                  <td>{g.outOf}</td>
                  <td>{got(g.got)}</td>
                </tr>
              ))}
            {weighted &&
              sheet.groups.map((g) => (
                <tr key={`p${g.counts}`}>
                  <th scope="row">
                    {g.counts}% of {g.labels.join(" + ")} ({g.counts}% of {g.outOf}={g.countedOutOf})
                  </th>
                  <td>{g.countedOutOf}</td>
                  <td>{got(g.countedGot)}</td>
                </tr>
              ))}
            <tr className="ms-total">
              <th scope="row">{totalLine.label}</th>
              <td>{sheet.outOf}</td>
              <td>{got(sheet.total)}</td>
            </tr>
          </tbody>
        </table>
      )}

      {rows.length > 0 && (
        <table className="ms-after ms-lines">
          <tbody>
            {Array.from({ length: Math.ceil(rows.length / perRow) }, (_, i) => rows.slice(i * perRow, i * perRow + perRow)).map((pair, i) => (
              <tr key={i}>
                {pair.map((l, j) => (
                  <Fragment key={j}>
                    <th scope="row">{l.label}</th>
                    {/* A last line on its own takes the rest of the row. */}
                    <td colSpan={pair.length < perRow ? 3 : 1}>{l.value}</td>
                  </Fragment>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <footer className="ms-foot">
        {h.footerNote && <p className="ms-note">{h.footerNote}</p>}
        {!h.signaturesInTable && (
          <div className="ms-signs">
            {h.signatures.map((sign, i) => (
              <span key={i}>{sign}</span>
            ))}
          </div>
        )}
      </footer>
    </article>
  );
}
