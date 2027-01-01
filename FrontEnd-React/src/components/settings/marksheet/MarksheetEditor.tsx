import { useRef, type CSSProperties, type ReactNode } from "react";
import { ArrowUp, Plus, X } from "lucide-react";
import { FIELD_SIZE_LABELS, MARKSHEET_LIMITS, NEXT_FIELD_SIZE, STUDENT_FIELD_LABELS, SUMMARY_LABELS } from "../../../constants/marksheet";
import { API_URL } from "../../../redux/api/baseQueryWithReauth";
import type { MarksheetDesign, MarksheetLetterhead, MarksheetPage, MarksheetTable, StudentFieldKey, SummaryKey } from "../../../types";
import { sampleSheet } from "../../../utils/marksheet";
import { SAMPLE, Watermarks } from "../../marksheet/MarksheetSheet";
import "../../marksheet/marksheet.css";
import { Select } from "../../ui/Select";

interface Props {
  design: MarksheetDesign;
  change: (patch: Partial<MarksheetDesign>) => void;
  /** The marks it is seen on: a class's own, from its exam timetable. Only read here. */
  table: MarksheetTable;
  head: MarksheetLetterhead;
  changeHead: (patch: Partial<MarksheetLetterhead>) => void;
  page: MarksheetPage;
  errors: Record<string, string>;
  /** The second logo is a file: it is kept (or removed, with null) at once. */
  onBoardLogo: (file: File | null) => void;
}

type HeadKey = "name" | "topLine" | "address" | "email" | "phone";
/** The parts of the table that can be left out: null is left out. */
type TablePart = "tableTitle" | "totalColumn" | "totalRow" | "percentageRow";

const moved = <T,>(list: T[], from: number, to: number) => {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
};
const without = <T,>(list: T[], at: number) => list.filter((_, i) => i !== at);
const withAt = <T,>(list: T[], at: number, patch: Partial<T>) => list.map((item, i) => (i === at ? { ...item, ...patch } : item));

function Remove({ what, onClick }: { what: string; onClick: () => void }) {
  return (
    <button type="button" className="ms-x" aria-label={`Remove ${what}`} title="Remove" onClick={onClick}>
      <X size={13} aria-hidden />
    </button>
  );
}

/** One step up the sheet. */
function Earlier({ what, index, onClick }: { what: string; index: number; onClick: () => void }) {
  return (
    <button type="button" className="ms-x" aria-label={`Move ${what} up`} title="Move up" disabled={index === 0} onClick={onClick}>
      <ArrowUp size={13} aria-hidden />
    </button>
  );
}

function Add({ label, onClick, disabled, children }: { label?: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" className="ms-plus" aria-label={label} onClick={onClick} disabled={disabled}>
      <Plus size={13} aria-hidden />
      {children}
    </button>
  );
}

/** The marksheet as it prints, with every word of the design open: typed over, moved, removed and added where it stands. The exams and subjects are the exam timetable's. */
export function MarksheetEditor({ design, change, table, head, changeHead, page, errors, onBoardLogo }: Props) {
  const { school, boardLogo } = page;
  const { studentFields, summary } = design;
  const bad = (path: string) => !!errors[`design.${path}`] || undefined;
  const logoInput = useRef<HTMLInputElement>(null);
  const sums = sampleSheet(table, true);
  const totalColumn = design.totalColumn !== null;
  const width = 1 + sums.columns.length + (totalColumn ? 1 : 0);

  const headBox = (key: HeadKey, label: string) => (
    <input aria-label={label} placeholder={label} value={head[key] ?? school[key] ?? ""} onChange={(e) => changeHead({ [key]: e.target.value })} />
  );
  const partBox = (part: TablePart, label: string, what: string) => (
    <>
      <input aria-label={label} placeholder={label} value={design[part] ?? ""} maxLength={40} onChange={(e) => change({ [part]: e.target.value })} />
      <span className="ms-tools">
        <Remove what={what} onClick={() => change({ [part]: null })} />
      </span>
    </>
  );

  // ----- signatures: at the foot, or as rows of the table -----
  const signBox = (sign: string, i: number) => (
    <>
      <input aria-label={`Signature ${i + 1}`} value={sign} maxLength={40} onChange={(e) => changeHead({ signatures: head.signatures.map((s, at) => (at === i ? e.target.value : s)) })} />
      <span className="ms-tools">
        <Remove what={`signature ${i + 1}`} onClick={() => changeHead({ signatures: without(head.signatures, i) })} />
      </span>
    </>
  );
  const addSignature = (
    <Add label="Add signature" disabled={head.signatures.length >= MARKSHEET_LIMITS.signatures} onClick={() => changeHead({ signatures: [...head.signatures, "Signature"] })}>
      Signature
    </Add>
  );

  return (
    <article
      className={`marksheet ms-edit ms-${head.layout} ms-${head.textSize} ms-fields-${head.fieldStyle}`}
      style={{ "--ms-color": head.color, "--ms-title": head.titleColor ?? head.color } as CSSProperties}
      aria-label="Marksheet editor"
    >
      <Watermarks head={head} school={school} />
      <header className="ms-head">
        <div className="ms-logobox">
          {head.showLogo ? (
            <>
              {school.logoUrl ? <img className="ms-logo" src={`${API_URL}${school.logoUrl}`} alt="School logo" /> : <span className="ms-logo-empty">Logo</span>}
              <Remove what="logo" onClick={() => changeHead({ showLogo: false })} />
            </>
          ) : (
            <Add label="Add logo" onClick={() => changeHead({ showLogo: true })}>
              Logo
            </Add>
          )}
        </div>
        <div className="ms-school">
          <p>{headBox("topLine", "Top line (DISE, affiliation code)")}</p>
          <h1>{headBox("name", "School name")}</h1>
          <p>{headBox("address", "Address")}</p>
          <p style={{ display: "flex", gap: 6 }}>
            {headBox("email", "E-mail")}
            {headBox("phone", "Contact numbers")}
          </p>
        </div>
        <div className="ms-logobox">
          {boardLogo ? (
            <>
              <img className="ms-logo" src={boardLogo} alt="Second logo" />
              <Remove what="second logo" onClick={() => onBoardLogo(null)} />
            </>
          ) : (
            <Add label="Add second logo" onClick={() => logoInput.current?.click()}>
              Logo 2
            </Add>
          )}
          <input
            ref={logoInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label="Choose the second logo"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onBoardLogo(file);
              e.target.value = "";
            }}
          />
        </div>
      </header>
      {head.showSession ? (
        <p className="ms-session">
          Session - {school.session ?? ""}{" "}
          <span className="ms-tools">
            <Remove what="session line" onClick={() => changeHead({ showSession: false })} />
          </span>
        </p>
      ) : (
        <p className="ms-session">
          <Add label="Add session line" onClick={() => changeHead({ showSession: true })}>
            Session
          </Add>
        </p>
      )}
      <h2>
        <input aria-label="Heading of the sheet" placeholder="Heading of the sheet" value={head.title} maxLength={80} onChange={(e) => changeHead({ title: e.target.value })} />
      </h2>

      <div className="ms-fields">
        {studentFields.map((f, i) => (
          <div key={i} className={`ms-field ms-${f.size}`}>
            <input
              aria-label={`Field ${i + 1}`}
              value={f.label}
              maxLength={40}
              aria-invalid={bad(`studentFields.${i}.label`)}
              onChange={(e) => change({ studentFields: withAt(studentFields, i, { label: e.target.value }) })}
            />
            <span className="ms-sample">: {SAMPLE[f.key]}</span>
            <span className="ms-tools">
              <button type="button" className="ms-x ms-wide" aria-label={`Width of field ${i + 1}`} title="Width" onClick={() => change({ studentFields: withAt(studentFields, i, { size: NEXT_FIELD_SIZE[f.size] }) })}>
                {FIELD_SIZE_LABELS[f.size]}
              </button>
              <Earlier what={`field ${i + 1}`} index={i} onClick={() => change({ studentFields: moved(studentFields, i, i - 1) })} />
              <Remove what={`field ${i + 1}`} onClick={() => change({ studentFields: without(studentFields, i) })} />
            </span>
          </div>
        ))}
      </div>
      <div className="ms-adds">
        <div className="ms-add">
          <Select
            aria-label="Add a field"
            placeholder="+ Field"
            value=""
            disabled={studentFields.length >= MARKSHEET_LIMITS.studentFields}
            options={(Object.keys(STUDENT_FIELD_LABELS) as StudentFieldKey[])
              .filter((key) => key === "custom" || !studentFields.some((f) => f.key === key))
              .map((key) => ({ value: key, label: STUDENT_FIELD_LABELS[key] }))}
            onChange={(key) => {
              if (key) change({ studentFields: [...studentFields, { key: key as StudentFieldKey, label: STUDENT_FIELD_LABELS[key as StudentFieldKey], size: "half" }] });
            }}
          />
        </div>
      </div>

      <table>
        <thead>
          {design.tableTitle !== null && (
            <tr>
              <th colSpan={width}>
                <span className="ms-row">{partBox("tableTitle", "Heading above the table", "heading above the table")}</span>
              </th>
            </tr>
          )}
          <tr>
            <th scope="col">SUBJECT</th>
            {sums.columns.map((c, i) => (
              <th key={i} scope="col">
                {c.label}
              </th>
            ))}
            {totalColumn && <th scope="col" style={{ width: 130 }}>{partBox("totalColumn", "Total column name", "total column")}</th>}
          </tr>
          <tr>
            <th scope="row">Max marks</th>
            {sums.columns.map((c, i) => (
              <th key={i}>{c.max}</th>
            ))}
            {totalColumn && <th>{sums.rowMax}</th>}
          </tr>
        </thead>
        <tbody>
          {[...sums.lines, ...sums.graded].map((l, i) => (
            <tr key={i}>
              <th scope="row">{l.label}</th>
              {l.cells.map((cell, k) => (
                <td key={k}>{cell}</td>
              ))}
              {totalColumn && <td className="ms-auto">{i < sums.lines.length ? l.total || "auto" : ""}</td>}
            </tr>
          ))}
          {design.totalRow !== null && (
            <tr className="ms-total">
              <th scope="row">
                <span className="ms-row">{partBox("totalRow", "Total row name", "total row")}</span>
              </th>
              {sums.columns.map((c, i) => (
                <td key={i} className="ms-auto">
                  {c.outOf || ""}
                </td>
              ))}
              {totalColumn && <td className="ms-auto">{sums.grandOutOf || ""}</td>}
            </tr>
          )}
          {design.percentageRow !== null && (
            <tr className="ms-total">
              <th scope="row">
                <span className="ms-row">{partBox("percentageRow", "Percentage row name", "percentage row")}</span>
              </th>
              {Array.from({ length: width - 1 }, (_, i) => (
                <td key={i} className="ms-auto">
                  auto %
                </td>
              ))}
            </tr>
          )}
          {head.signaturesInTable &&
            head.signatures.map((sign, i) => (
              <tr key={`s${i}`} className="ms-sign-row">
                <th scope="row">
                  <span className="ms-row">{signBox(sign, i)}</span>
                </th>
                {Array.from({ length: width - 1 }, (_, k) => (
                  <td key={k} />
                ))}
              </tr>
            ))}
        </tbody>
      </table>
      <p className="ms-legend">Exams and subjects come from the exam timetable.</p>
      <div className="ms-adds">
        {design.totalColumn === null && (
          <Add label="Add total column" onClick={() => change({ totalColumn: "Grand Total" })}>
            Total column
          </Add>
        )}
        {design.totalRow === null && (
          <Add label="Add total row" onClick={() => change({ totalRow: "Total" })}>
            Total row
          </Add>
        )}
        {design.percentageRow === null && (
          <Add label="Add percentage row" onClick={() => change({ percentageRow: "Percentage" })}>
            Percentage row
          </Add>
        )}
        {design.tableTitle === null && (
          <Add label="Add heading above the table" onClick={() => change({ tableTitle: "Statement Of Marks" })}>
            Table heading
          </Add>
        )}
        {head.signaturesInTable ? (
          <>
            {addSignature}
            <button type="button" className="ms-plus" onClick={() => changeHead({ signaturesInTable: false })}>
              Signatures at the bottom
            </button>
          </>
        ) : (
          <button type="button" className="ms-plus" onClick={() => changeHead({ signaturesInTable: true })}>
            Signatures inside the table
          </button>
        )}
      </div>

      {summary.length > 0 && (
        <table>
          <tbody>
            {summary.map((l, i) => (
              <tr key={i}>
                <th scope="row">
                  <input aria-label={`Bottom line ${i + 1}`} value={l.label} maxLength={40} aria-invalid={bad(`summary.${i}.label`)} onChange={(e) => change({ summary: withAt(summary, i, { label: e.target.value }) })} />
                </th>
                <td style={{ width: 90 }}>
                  <span className="ms-tools">
                    <Earlier what={`bottom line ${i + 1}`} index={i} onClick={() => change({ summary: moved(summary, i, i - 1) })} />
                    <Remove what={`bottom line ${i + 1}`} onClick={() => change({ summary: without(summary, i) })} />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="ms-adds">
        <div className="ms-add">
          <Select
            aria-label="Add a line"
            placeholder="+ Bottom line"
            value=""
            disabled={summary.length >= MARKSHEET_LIMITS.summary}
            options={(Object.keys(SUMMARY_LABELS) as SummaryKey[])
              .filter((key) => key === "custom" || !summary.some((l) => l.key === key))
              .map((key) => ({ value: key, label: SUMMARY_LABELS[key] }))}
            onChange={(key) => {
              if (key) change({ summary: [...summary, { key: key as SummaryKey, label: SUMMARY_LABELS[key as SummaryKey] }] });
            }}
          />
        </div>
        <button type="button" className="ms-plus" aria-pressed={design.summaryPairs} onClick={() => change({ summaryPairs: !design.summaryPairs })}>
          {design.summaryPairs ? "Two in a row: on" : "Two in a row: off"}
        </button>
      </div>

      <footer className="ms-foot">
        <p className="ms-note">
          <input aria-label="Note above the signatures" placeholder="Note above the signatures" value={head.footerNote ?? ""} maxLength={200} onChange={(e) => changeHead({ footerNote: e.target.value })} />
        </p>
        {!head.signaturesInTable && (
          <div className="ms-signs">
            {head.signatures.map((sign, i) => (
              <div key={i}>{signBox(sign, i)}</div>
            ))}
            {addSignature}
          </div>
        )}
      </footer>
    </article>
  );
}
