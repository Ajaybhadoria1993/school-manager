import { Fragment, useRef, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft, ArrowUp, Plus, X } from "lucide-react";
import { FIELD_SIZE_LABELS, MARKSHEET_LIMITS, NEXT_FIELD_SIZE, STUDENT_FIELD_LABELS, SUMMARY_LABELS } from "../../../constants/marksheet";
import { API_URL } from "../../../redux/api/baseQueryWithReauth";
import type { MarksheetLetterhead, MarksheetPage, StudentFieldKey, SummaryKey } from "../../../types";
import { sampleSheet, templateOf, type TemplateDraft } from "../../../utils/marksheet";
import { SAMPLE, Watermarks } from "../../marksheet/MarksheetSheet";
import "../../marksheet/marksheet.css";
import { Select } from "../../ui/Select";

interface Props {
  draft: TemplateDraft;
  change: (patch: Partial<TemplateDraft>) => void;
  head: MarksheetLetterhead;
  changeHead: (patch: Partial<MarksheetLetterhead>) => void;
  page: MarksheetPage;
  errors: Record<string, string>;
  /** The second logo is a file: it is kept (or removed, with null) at once. */
  onBoardLogo: (file: File | null) => void;
}

type Subject = TemplateDraft["subjects"][number];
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

/** One step earlier (up the sheet, or to the left). */
function Earlier({ what, index, left, onClick }: { what: string; index: number; left?: boolean; onClick: () => void }) {
  const Arrow = left ? ArrowLeft : ArrowUp;
  return (
    <button type="button" className="ms-x" aria-label={`Move ${what} ${left ? "left" : "up"}`} title={left ? "Move left" : "Move up"} disabled={index === 0} onClick={onClick}>
      <Arrow size={13} aria-hidden />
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

/** The marksheet as it prints, with every word and box on it open: typed over, moved, removed and added where it stands. */
export function MarksheetEditor({ draft, change, head, changeHead, page, errors, onBoardLogo }: Props) {
  const { school, boardLogo } = page;
  const { columns, subjects, studentFields, summary } = draft;
  const bad = (path: string) => !!errors[path] || undefined;
  const logoInput = useRef<HTMLInputElement>(null);
  /** What the totals of the boxes come to, shown in the rows and column the app adds up. */
  const sums = sampleSheet(templateOf(draft).template);
  const totalColumn = draft.totalColumn !== null;
  const width = 2 + columns.length + (totalColumn ? 1 : 0);

  const headBox = (key: HeadKey, label: string) => (
    <input aria-label={label} placeholder={label} value={head[key] ?? school[key] ?? ""} onChange={(e) => changeHead({ [key]: e.target.value })} />
  );
  const partBox = (part: TablePart, label: string, what: string) => (
    <>
      <input aria-label={label} placeholder={label} value={draft[part] ?? ""} maxLength={40} onChange={(e) => change({ [part]: e.target.value })} />
      <span className="ms-tools">
        <Remove what={what} onClick={() => change({ [part]: null })} />
      </span>
    </>
  );

  // ----- exams (the columns): every subject line has a box under each -----
  const everyPart = (next: (cells: string[]) => string[]) => subjects.map((s) => ({ ...s, parts: s.parts.map((p) => ({ ...p, cells: next(p.cells) })) }));
  const addColumn = () =>
    change({ columns: [...columns, { label: `EXAM ${columns.length + 1}`, counts: "100" }], subjects: everyPart((cells) => [...cells, cells[cells.length - 1] ?? "100"]) });
  const removeColumn = (i: number) => change({ columns: without(columns, i), subjects: everyPart((cells) => without(cells, i)) });
  const moveColumn = (i: number) => change({ columns: moved(columns, i, i - 1), subjects: everyPart((cells) => moved(cells, i, i - 1)) });
  /** The number every box of an exam holds, when they hold the same. */
  const commonOf = (i: number) => {
    const marks = subjects.flatMap((s) => s.parts.map((p) => p.cells[i])).filter((c) => c !== "" && c.toUpperCase() !== "G");
    return marks.length > 0 && marks.every((c) => c === marks[0]) ? marks[0] : "";
  };
  /** Writes one number in every box of an exam; the graded lines stay graded. */
  const setMax = (i: number, value: string) => change({ subjects: everyPart((cells) => cells.map((c, at) => (at === i && c.toUpperCase() !== "G" ? value : c))) });

  // ----- subjects (the lines) -----
  const setSubject = (i: number, patch: Partial<Subject>) => change({ subjects: withAt(subjects, i, patch) });
  const newLine = () => ({ name: "", cells: columns.map((_, i) => commonOf(i) || "100") });
  const addSubjects = (names: string[]) => change({ subjects: [...subjects, ...names.map((name) => ({ name, parts: [newLine()] }))].slice(0, MARKSHEET_LIMITS.subjects) });
  const addPart = (i: number) => {
    const parts = subjects[i].parts;
    setSubject(i, { parts: [...parts, { name: "", cells: [...parts[parts.length - 1].cells] }] });
  };
  const classSubjects = [...new Set(page.classes.filter((c) => draft.classIds.includes(c.id)).flatMap((c) => c.subjects))];
  const missing = (classSubjects.length ? classSubjects : page.subjects).filter((name) => !subjects.some((s) => s.name.toLowerCase() === name.toLowerCase()));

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
          {draft.tableTitle !== null && (
            <tr>
              <th colSpan={width}>
                <span className="ms-row">{partBox("tableTitle", "Heading above the table", "heading above the table")}</span>
              </th>
            </tr>
          )}
          <tr>
            <th scope="col" colSpan={2}>
              SUBJECT
            </th>
            {columns.map((c, i) => (
              <th key={i} scope="col">
                <input aria-label={`Exam ${i + 1} name`} value={c.label} maxLength={30} aria-invalid={bad(`columns.${i}.label`)} onChange={(e) => change({ columns: withAt(columns, i, { label: e.target.value }) })} />
                <span className="ms-tools">
                  <Earlier left what={`exam ${i + 1}`} index={i} onClick={() => moveColumn(i)} />
                  <Remove what={`exam ${i + 1}`} onClick={() => removeColumn(i)} />
                </span>
              </th>
            ))}
            {totalColumn && <th scope="col" style={{ width: 100 }}>{partBox("totalColumn", "Total column name", "total column")}</th>}
          </tr>
          <tr>
            <th scope="row" colSpan={2}>
              Max marks (all lines)
            </th>
            {columns.map((_, i) => (
              <th key={i}>
                <input aria-label={`Exam ${i + 1} max marks`} inputMode="numeric" value={commonOf(i)} placeholder="-" onChange={(e) => setMax(i, e.target.value)} />
              </th>
            ))}
            {totalColumn && <th>{sums.rowMax}</th>}
          </tr>
          <tr>
            <th scope="row" colSpan={2}>
              Counts % in result
            </th>
            {columns.map((c, i) => (
              <th key={i}>
                <input aria-label={`Exam ${i + 1} counts`} inputMode="numeric" value={c.counts} aria-invalid={bad(`columns.${i}.counts`)} onChange={(e) => change({ columns: withAt(columns, i, { counts: e.target.value }) })} />
              </th>
            ))}
            {totalColumn && <th />}
          </tr>
        </thead>
        <tbody>
          {subjects.map((s, i) => (
            <Fragment key={i}>
              {s.parts.map((p, j) => (
                <tr key={j}>
                  {j === 0 && (
                    <th scope="row" rowSpan={s.parts.length} style={{ width: 150 }}>
                      <input aria-label={`Subject ${i + 1}`} placeholder="Subject" value={s.name} maxLength={60} aria-invalid={bad(`subjects.${i}.name`)} onChange={(e) => setSubject(i, { name: e.target.value })} />
                      <span className="ms-tools">
                        <Earlier what={`subject ${i + 1}`} index={i} onClick={() => change({ subjects: moved(subjects, i, i - 1) })} />
                        <Remove what={`subject ${i + 1}`} onClick={() => change({ subjects: without(subjects, i) })} />
                        <Add label={`Add a line to ${s.name || `subject ${i + 1}`}`} disabled={s.parts.length >= MARKSHEET_LIMITS.parts} onClick={() => addPart(i)}>
                          Line
                        </Add>
                      </span>
                    </th>
                  )}
                  <td style={{ width: 112 }}>
                    <span className="ms-row">
                      <input
                        aria-label={`Subject ${i + 1} line ${j + 1}`}
                        placeholder={s.parts.length > 1 ? "Written, Oral…" : ""}
                        value={p.name}
                        maxLength={20}
                        aria-invalid={bad(`subjects.${i}.parts.${j}.name`)}
                        onChange={(e) => setSubject(i, { parts: withAt(s.parts, j, { name: e.target.value }) })}
                      />
                      {s.parts.length > 1 && <Remove what={`line ${j + 1} of subject ${i + 1}`} onClick={() => setSubject(i, { parts: without(s.parts, j) })} />}
                    </span>
                  </td>
                  {columns.map((c, k) => (
                    <td key={k}>
                      <input
                        aria-label={[s.name, p.name, c.label].filter(Boolean).join(" ")}
                        placeholder="-"
                        value={p.cells[k] ?? ""}
                        aria-invalid={bad(`subjects.${i}.parts.${j}.cells.${k}`)}
                        onChange={(e) => setSubject(i, { parts: withAt(s.parts, j, { cells: p.cells.map((cell, at) => (at === k ? e.target.value : cell)) }) })}
                      />
                    </td>
                  ))}
                  {totalColumn && <td className="ms-auto">{p.cells.some((c) => c !== "" && c.toUpperCase() !== "G") ? "auto" : ""}</td>}
                </tr>
              ))}
            </Fragment>
          ))}
          {draft.totalRow !== null && (
            <tr className="ms-total">
              <th scope="row" colSpan={2}>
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
          {draft.percentageRow !== null && (
            <tr className="ms-total">
              <th scope="row" colSpan={2}>
                <span className="ms-row">{partBox("percentageRow", "Percentage row name", "percentage row")}</span>
              </th>
              {Array.from({ length: width - 2 }, (_, i) => (
                <td key={i} className="ms-auto">
                  auto %
                </td>
              ))}
            </tr>
          )}
          {head.signaturesInTable &&
            head.signatures.map((sign, i) => (
              <tr key={`s${i}`} className="ms-sign-row">
                <th scope="row" colSpan={2}>
                  <span className="ms-row">{signBox(sign, i)}</span>
                </th>
                {Array.from({ length: width - 2 }, (_, k) => (
                  <td key={k} />
                ))}
              </tr>
            ))}
        </tbody>
      </table>
      <p className="ms-legend">In a box: a number = max marks, G = grade, empty = not in that exam.</p>
      <div className="ms-adds">
        <Add label="Add subject" disabled={subjects.length >= MARKSHEET_LIMITS.subjects} onClick={() => addSubjects([""])}>
          Subject
        </Add>
        <Add label="Add class subjects" disabled={missing.length === 0} onClick={() => addSubjects(missing)}>
          Class subjects
        </Add>
        <Add label="Add exam" disabled={columns.length >= MARKSHEET_LIMITS.columns} onClick={addColumn}>
          Exam
        </Add>
        {draft.totalColumn === null && (
          <Add label="Add total column" onClick={() => change({ totalColumn: "Grand Total" })}>
            Total column
          </Add>
        )}
        {draft.totalRow === null && (
          <Add label="Add total row" onClick={() => change({ totalRow: "Total" })}>
            Total row
          </Add>
        )}
        {draft.percentageRow === null && (
          <Add label="Add percentage row" onClick={() => change({ percentageRow: "Percentage" })}>
            Percentage row
          </Add>
        )}
        {draft.tableTitle === null && (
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
        <button type="button" className="ms-plus" aria-pressed={draft.summaryPairs} onClick={() => change({ summaryPairs: !draft.summaryPairs })}>
          {draft.summaryPairs ? "Two in a row: on" : "Two in a row: off"}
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
