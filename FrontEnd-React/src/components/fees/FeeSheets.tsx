import { modeLabel, startCapital, waitingIn, waitingWords } from "../../constants/fees";
import { API_URL } from "../../redux/api/baseQueryWithReauth";
import type { FeeAccount, FeePayment } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { rupees, rupeesInWords } from "../../utils/fees";

/**
 * What the school gives a family on paper (or saves as a PDF): the receipt of one payment, and the student's whole fee bill, each under the
 * school's name, logo and address.
 */
const CELL = { border: "1px solid #999", padding: "4px 8px", textAlign: "left" as const };
const RIGHT = { ...CELL, textAlign: "right" as const };
const PAGE = { color: "#111", background: "white", fontFamily: "sans-serif", fontSize: 12, padding: 4 };
const TABLE = { width: "100%", borderCollapse: "collapse" as const, marginTop: 8 };

/** `printOnly`: the window around the paper already says what it is, so the title shows only on the printed page. */
function Letterhead({ school, title, printOnly = false }: { school: FeeAccount["school"]; title: string; printOnly?: boolean }) {
  const contact = [school.phone, school.email].filter(Boolean).join("  ·  ");
  const board = [school.board, school.affiliationNumber ? `Affiliation No. ${school.affiliationNumber}` : null].filter(Boolean).join("  ·  ");
  return (
    <header style={{ display: "flex", alignItems: "center", gap: 12, borderBottom: "2px solid #111", paddingBottom: 8 }}>
      {school.logoUrl && <img src={`${API_URL}${school.logoUrl}`} alt="" style={{ width: 56, height: 56, objectFit: "contain" }} />}
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 20, fontWeight: 700 }}>{school.name}</div>
        {school.address && <div>{school.address}</div>}
        {contact && <div>{contact}</div>}
        {board && <div>{board}</div>}
      </div>
      <div className={printOnly ? "hidden print:block" : undefined} style={{ fontSize: 16, fontWeight: 700 }}>
        {title}
      </div>
    </header>
  );
}

function Who({ account, extra }: { account: FeeAccount; extra: [string, string][] }) {
  const parent = account.student.guardians[0];
  const rows: [string, string][] = [
    ...extra,
    ["Student", account.student.name],
    ["Admission no.", account.student.admissionNumber],
    ["Class", account.student.classLabel ?? "-"],
    ["Session", account.year.name],
    ...(parent ? ([[parent.relation, parent.name]] as [string, string][]) : []),
  ];
  return (
    <dl style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "2px 24px", margin: "10px 0 0" }}>
      {rows.map(([label, value]) => (
        <div key={label} style={{ display: "flex", gap: 8 }}>
          <dt style={{ width: 90, color: "#555" }}>{label}</dt>
          <dd style={{ margin: 0, fontWeight: 600 }}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Where the session stood right after THIS payment (owner, 2026-12-22): paid and due so far, the advance, what is due now and what comes next.
 * A later payment never changes it. The whole year's account is the Fee bill, a paper of its own. An earlier session still unpaid and cheques not
 * cleared are said as they stand today.
 */
function AfterPayment({ account, payment }: { account: FeeAccount; payment: FeePayment }) {
  const { after } = payment;
  const others = account.years.filter((y) => y.id !== account.year.id && y.due > 0);
  return (
    <>
      <h3 style={{ margin: "14px 0 0", fontSize: 13 }}>{`After this payment (${account.year.name})`}</h3>
      <p style={{ margin: "4px 0 0" }}>{`Total paid so far: ${rupees(after.paid)}`}</p>
      <p style={{ margin: "4px 0 0" }}>{`Still to pay: ${rupees(after.due)}`}</p>
      {after.advance > 0 && <p style={{ margin: "4px 0 0" }}>{`Advance with the school: ${rupees(after.advance)}`}</p>}
      {after.now > 0 && <p style={{ margin: "6px 0 0", fontWeight: 700 }}>{`Due now: ${rupees(after.now)}`}</p>}
      {after.next && <p style={{ margin: "4px 0 0", fontWeight: 700 }}>{`Next payment: ${rupees(after.next.amount)} by ${formatDay(after.next.date)} (${after.next.names.join(", ")})`}</p>}
      {!after.now && !after.next && others.length === 0 && <p style={{ margin: "6px 0 0", fontWeight: 700 }}>No further amount is due</p>}
      {others.map((y) => (
        <p key={y.id} style={{ margin: "6px 0 0" }}>{`Also to pay for ${y.name}: ${rupees(y.due)}`}</p>
      ))}
      {account.coming.cheques.length > 0 && (
        <p style={{ margin: "4px 0 0" }}>{`${startCapital(waitingWords(account.coming.cheques.map((c) => c.mode), true))} not cleared yet (not counted as paid): ${account.coming.cheques.map((c) => `${c.number} ${rupees(c.amount)}`).join(", ")}`}</p>
      )}
    </>
  );
}

export function ReceiptSheet({ account, payment }: { account: FeeAccount; payment: FeePayment }) {
  const cancelled = payment.status === "cancelled" || payment.status === "bounced";
  const discount = payment.off > 0;
  return (
    <section className="print-page" aria-label={`Receipt ${payment.number}`} style={PAGE}>
      <Letterhead school={account.school} title="Fee receipt" />
      {cancelled && <p style={{ margin: "8px 0 0", border: "2px solid #b91c1c", color: "#b91c1c", fontSize: 14, fontWeight: 700, padding: 6, textAlign: "center" }}>{`${payment.status === "bounced" ? "BOUNCED" : "CANCELLED"}: ${payment.cancelled?.reason ?? ""}`}</p>}
      {payment.status === "pending" && <p style={{ margin: "8px 0 0", border: "2px solid #b45309", color: "#b45309", fontSize: 14, fontWeight: 700, padding: 6, textAlign: "center" }}>{`NOT CLEARED YET: counted when the ${waitingWords([payment.mode])} is cleared`}</p>}
      <Who account={account} extra={[["Receipt no.", payment.number], ["Date", formatDay(payment.paidOn)]]} />
      <table style={TABLE}>
        <thead>
          <tr>
            <th style={CELL}>Fee</th>
            {discount && <th style={RIGHT}>Discount</th>}
            <th style={RIGHT}>Paid</th>
            <th style={RIGHT}>Left on this fee</th>
          </tr>
        </thead>
        <tbody>
          {payment.lines.map((l, i) => (
            <tr key={i}>
              <td style={CELL}>{l.fromAdvance ? `${l.name} (from advance)` : l.name}</td>
              {discount && <td style={RIGHT}>{l.off > 0 ? rupees(l.off) : "-"}</td>}
              <td style={RIGHT}>{rupees(l.amount)}</td>
              <td style={RIGHT}>{rupees(l.left)}</td>
            </tr>
          ))}
          {payment.advance > 0 && (
            <tr>
              <td style={CELL}>Kept as advance</td>
              {discount && <td style={RIGHT}>-</td>}
              <td style={RIGHT}>{rupees(payment.advance)}</td>
              <td style={RIGHT} />
            </tr>
          )}
          <tr>
            <th style={CELL}>Total</th>
            {discount && <th style={RIGHT}>{rupees(payment.off)}</th>}
            <th style={RIGHT}>{rupees(payment.amount)}</th>
            <th style={RIGHT} />
          </tr>
        </tbody>
      </table>
      <p style={{ margin: "8px 0 0", fontWeight: 600 }}>{rupeesInWords(payment.amount)}</p>
      <p style={{ margin: "4px 0 0" }}>{`Paid by ${modeLabel(payment.mode)}${payment.reference ? ` (${payment.reference})` : ""}${payment.note ? `  ·  ${payment.note}` : ""}`}</p>
      <AfterPayment account={account} payment={payment} />
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 36 }}>
        <span>{`Received by ${payment.receivedBy}`}</span>
        <span style={{ borderTop: "1px solid #555", paddingTop: 2, minWidth: 160, textAlign: "center" }}>Signature</span>
      </div>
      <p style={{ margin: "20px 0 0", textAlign: "center", opacity: 0.55, fontSize: 9 }}>Powered by EduCentrex</p>
    </section>
  );
}

export function BillSheet({ account }: { account: FeeAccount }) {
  const discount = account.totals.discount > 0;
  const paid = account.payments.filter((p) => p.status === "valid");
  return (
    <section className="print-page" aria-label={`Fee bill of ${account.student.name}`} style={PAGE}>
      <Letterhead school={account.school} title="Fee bill" printOnly />
      <Who account={account} extra={[["Date", formatDay(account.today)]]} />
      <table style={TABLE}>
        <thead>
          <tr>
            <th style={CELL}>Fee</th>
            <th style={CELL}>Due date</th>
            <th style={RIGHT}>Amount</th>
            {discount && <th style={RIGHT}>Discount</th>}
            <th style={RIGHT}>Paid</th>
            <th style={RIGHT}>Due</th>
          </tr>
        </thead>
        <tbody>
          {account.lines.map((l) => (
            <tr key={l.id}>
              <td style={CELL}>{l.name}</td>
              <td style={CELL}>{formatDay(l.dueDate)}</td>
              <td style={RIGHT}>{rupees(l.amount)}</td>
              {discount && <td style={RIGHT}>{l.discount + l.off > 0 ? rupees(l.discount + l.off) : "-"}</td>}
              <td style={RIGHT}>{rupees(l.paid)}</td>
              <td style={RIGHT}>{rupees(l.due)}</td>
            </tr>
          ))}
          <tr>
            <th style={CELL} colSpan={2}>
              Total
            </th>
            <th style={RIGHT}>{rupees(account.totals.total + account.totals.discount)}</th>
            {discount && <th style={RIGHT}>{rupees(account.totals.discount)}</th>}
            <th style={RIGHT}>{rupees(account.totals.paid)}</th>
            <th style={RIGHT}>{rupees(account.totals.due)}</th>
          </tr>
        </tbody>
      </table>
      {account.totals.dueNow > 0 && <p style={{ margin: "8px 0 0", fontSize: 14, fontWeight: 700 }}>{`To pay now: ${rupees(account.totals.dueNow)}`}</p>}
      {paid.length > 0 && (
        <>
          <h3 style={{ margin: "14px 0 0", fontSize: 13 }}>Payments</h3>
          <table style={TABLE}>
            <thead>
              <tr>
                <th style={CELL}>Receipt no.</th>
                <th style={CELL}>Date</th>
                <th style={CELL}>Paid by</th>
                <th style={RIGHT}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {paid.map((p) => (
                <tr key={p.id}>
                  <td style={CELL}>{p.number}</td>
                  <td style={CELL}>{formatDay(p.paidOn)}</td>
                  <td style={CELL}>{modeLabel(p.mode)}</td>
                  <td style={RIGHT}>{rupees(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {account.totals.refunded > 0 && <p style={{ margin: "6px 0 0" }}>{`Given back: ${rupees(account.totals.refunded)}`}</p>}
      {account.totals.pending > 0 && <p style={{ margin: "6px 0 0" }}>{`${startCapital(waitingIn(account.payments, true))} not cleared yet: ${rupees(account.totals.pending)}`}</p>}
      {account.totals.advance > 0 && <p style={{ margin: "6px 0 0" }}>{`Advance with the school: ${rupees(account.totals.advance)}`}</p>}
    </section>
  );
}

/**
 * One paper for everything paid so far (2026-12-22, owner): each fee with its amount, what was paid on it and what is left of it, the
 * receipts that made the payments, and the totals. Unlike the fee bill it asks nothing: it says what has been received.
 */
export function TotalReceiptSheet({ account }: { account: FeeAccount }) {
  const paid = account.payments.filter((p) => p.status === "valid");
  const { totals } = account;
  return (
    <section className="print-page" aria-label={`Total receipt of ${account.student.name}`} style={PAGE}>
      <Letterhead school={account.school} title="Total receipt" printOnly />
      <Who account={account} extra={[["Date", formatDay(account.today)]]} />
      <table style={TABLE}>
        <thead>
          <tr>
            <th style={CELL}>Fee</th>
            <th style={RIGHT}>Amount</th>
            <th style={RIGHT}>Paid</th>
            <th style={RIGHT}>Left</th>
          </tr>
        </thead>
        <tbody>
          {account.lines.map((l) => (
            <tr key={l.id}>
              <td style={CELL}>{l.name}</td>
              <td style={RIGHT}>{rupees(l.net)}</td>
              <td style={RIGHT}>{rupees(l.paid)}</td>
              <td style={RIGHT}>{rupees(l.due)}</td>
            </tr>
          ))}
          <tr>
            <th style={CELL}>Total</th>
            <th style={RIGHT}>{rupees(totals.total)}</th>
            <th style={RIGHT}>{rupees(totals.paid)}</th>
            <th style={RIGHT}>{rupees(totals.due)}</th>
          </tr>
        </tbody>
      </table>
      <p style={{ margin: "8px 0 0", fontSize: 14, fontWeight: 700 }}>{`Paid so far: ${rupees(totals.paid)}`}</p>
      <p style={{ margin: "2px 0 0", fontSize: 14, fontWeight: 700 }}>{`Still to pay: ${rupees(totals.due)}`}</p>
      {paid.length > 0 && (
        <>
          <h3 style={{ margin: "14px 0 0", fontSize: 13 }}>Receipts</h3>
          <table style={TABLE}>
            <thead>
              <tr>
                <th style={CELL}>Receipt no.</th>
                <th style={CELL}>Date</th>
                <th style={CELL}>Paid by</th>
                <th style={RIGHT}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {paid.map((p) => (
                <tr key={p.id}>
                  <td style={CELL}>{p.number}</td>
                  <td style={CELL}>{formatDay(p.paidOn)}</td>
                  <td style={CELL}>{modeLabel(p.mode)}</td>
                  <td style={RIGHT}>{rupees(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {paid.some((p) => p.lines.length > 0) && (
        <>
          <h3 style={{ margin: "14px 0 0", fontSize: 13 }}>What each receipt paid</h3>
          <table style={TABLE}>
            <thead>
              <tr>
                <th style={CELL}>Receipt no.</th>
                <th style={CELL}>Fee</th>
                <th style={RIGHT}>Paid</th>
                <th style={RIGHT}>Left on the fee</th>
              </tr>
            </thead>
            <tbody>
              {paid.flatMap((p) =>
                p.lines.map((l, i) => (
                  <tr key={`${p.id}-${i}`}>
                    <td style={CELL}>{p.number}</td>
                    <td style={CELL}>{l.fromAdvance ? `${l.name} (from advance)` : l.name}</td>
                    <td style={RIGHT}>{rupees(l.amount)}</td>
                    <td style={RIGHT}>{rupees(l.left)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </>
      )}
      {totals.refunded > 0 && <p style={{ margin: "6px 0 0" }}>{`Given back: ${rupees(totals.refunded)}`}</p>}
      {totals.pending > 0 && <p style={{ margin: "6px 0 0" }}>{`${startCapital(waitingIn(account.payments, true))} not cleared yet: ${rupees(totals.pending)}`}</p>}
      {totals.advance > 0 && <p style={{ margin: "6px 0 0" }}>{`Advance with the school: ${rupees(totals.advance)}`}</p>}
    </section>
  );
}
