import { API_URL } from "../../redux/api/baseQueryWithReauth";
import type { ReportCard } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { sectionedName } from "../../utils/academics";
import { absentInText } from "../../utils/exams";
import "./documents.css";

/** "7:12" style marks: whole numbers without a decimal, half marks with one. */
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

const RESULT_WORDS = {
  pass: "Pass",
  fail: "Not passed (below the pass mark in a subject)",
  awaited: "Awaited (marks of some papers are not in yet)",
} as const;

/**
 * One student's exam report card on an A4 page: the school's header, the student, each subject's marks out of its maximum with the percentage,
 * the total and the result (a pass needs every subject with a mark at or above the pass mark), the attendance of the session,
 * and the lines to sign. No grades and no rank (2027-01-01, the owner); a grade given instead of marks stands in the place of the marks. A subject with no mark in yet shows "-" and is not in the total; an absent one says "Absent" and counts as 0 of its marks.
 */
export function ReportCardView({ card }: { card: ReportCard }) {
  const { school, student: s, totals, attendance: a } = card;
  // An exam given only in grades has no total: the grades themselves say whether it is passed.
  const graded = card.subjects.some((r) => r.given);
  const byGrades = card.subjects.some((r) => r.passed === false) ? "fail" : card.subjects.every((r) => r.absent || r.given || r.marks !== null) ? "pass" : "awaited";
  const result = totals?.result ?? (graded ? byGrades : null);
  return (
    <article className="report-card" aria-label={`Report card of ${s.name}`}>
      <header>
        {school.logoUrl && <img src={`${API_URL}${school.logoUrl}`} alt="" />}
        <div>
          <h1>{school.name}</h1>
          {school.address && <p style={{ margin: 0 }}>{school.address}</p>}
          <p className="small" style={{ margin: 0 }}>
            {[school.phone && `Phone ${school.phone}`, school.email, school.board && `${school.board}${school.affiliationNumber ? ` Affiliation ${school.affiliationNumber}` : ""}`].filter(Boolean).join(" · ")}
          </p>
        </div>
      </header>

      <h2>
        REPORT CARD · {card.exam.name} · {card.year.name}
      </h2>

      {s.photo && <img className="photo" src={s.photo} alt={`Photo of ${s.name}`} />}
      <dl className="student">
        <div>
          <dt>Student</dt>
          <dd>{s.name}</dd>
        </div>
        <div>
          <dt>Class</dt>
          <dd>{s.className ? sectionedName(s.className, s.sectionName, s.sectionCount) : "-"}</dd>
        </div>
        <div>
          <dt>Admission no.</dt>
          <dd>{s.admissionNumber}</dd>
        </div>
        <div>
          <dt>Roll no.</dt>
          <dd>{s.rollNumber ?? "-"}</dd>
        </div>
        <div>
          <dt>Date of birth</dt>
          <dd>{formatDay(s.dateOfBirth)}</dd>
        </div>
        <div>
          <dt>Father</dt>
          <dd>{s.fatherName ?? "-"}</dd>
        </div>
        <div>
          <dt>Mother</dt>
          <dd>{s.motherName ?? "-"}</dd>
        </div>
      </dl>

      <table>
        <caption className="sr-only">Marks in {card.exam.name}</caption>
        <thead>
          <tr>
            <th scope="col">Subject</th>
            <th scope="col" className="num">
              Marks
            </th>
            <th scope="col" className="num">
              Out of
            </th>
            <th scope="col" className="num">
              %
            </th>
          </tr>
        </thead>
        <tbody>
          {card.subjects.length === 0 ? (
            <tr>
              <td colSpan={4}>No paper of this exam is set for this class.</td>
            </tr>
          ) : (
            card.subjects.map((r) => (
              <tr key={r.subject}>
                <th scope="row" style={{ background: "transparent" }}>
                  {r.subject}
                </th>
                <td className={r.passed === false ? "num fail" : "num"}>
                  {r.absent ? "Absent" : (r.given ?? (r.marks === null ? "-" : num(r.marks)))}
                  {r.gradesIn && <span style={{ display: "block", fontSize: "0.85em" }}>{r.gradesIn.join(", ")}</span>}
                  {absentInText(r.absentIn) && <span style={{ display: "block", fontSize: "0.85em" }}>{absentInText(r.absentIn)}</span>}
                </td>
                <td className="num">{r.percent === null ? "-" : r.outOf}</td>
                {/* A grade given has no per cent of its own to show. */}
                <td className="num">{r.percent === null || r.given ? "-" : r.percent}</td>
              </tr>
            ))
          )}
        </tbody>
        {totals && (
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className="num">
                <b>{num(totals.marks)}</b>
              </td>
              <td className="num">{totals.outOf}</td>
              <td className="num">
                <b>{totals.percent}</b>
              </td>
            </tr>
          </tfoot>
        )}
      </table>

      <p style={{ margin: "3mm 0 0" }}>
        <b>Result:</b>{" "}
        {result === null ? "Marks are not in yet." : <b className={result === "fail" ? "fail" : undefined}>{RESULT_WORDS[result]}</b>}
      </p>
      <p style={{ margin: "1mm 0 0" }}>
        <b>Attendance:</b> {a.days === 0 ? "not taken yet" : `${a.present + a.late + a.half_day} of ${a.days} days (${a.percent}%)`}
      </p>
      {card.remark && (
        <p style={{ margin: "3mm 0 0" }}>
          <b>Class teacher&apos;s remark:</b> {card.remark}
        </p>
      )}
      <p className="small" style={{ margin: "3mm 0 0" }}>
        Pass mark {card.passPercent}%.
      </p>

      <div className="signs">
        <div>Class teacher{card.classTeacher ? `: ${card.classTeacher}` : ""}</div>
        <div>Parent</div>
        <div>Principal{card.principalName ? `: ${card.principalName}` : ""}</div>
      </div>
      <p className="small" style={{ margin: "4mm 0 0", textAlign: "right" }}>
        Printed on {formatDay(card.generatedOn)}
      </p>
    </article>
  );
}
