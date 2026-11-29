import { LETTER_NAMES } from "../../constants/letters";
import { API_URL } from "../../redux/api/baseQueryWithReauth";
import type { Letter } from "../../types";
import { letterDay } from "../../utils/letters";
import "../documents/documents.css";

/**
 * A letter of the school on an A4 page: the school's header, the number and the day, the letter as it was written, and the lines to sign (a joining
 * letter also has the person's own, to accept it). A cancelled one says so across the top, so such a copy is never taken for a good one.
 */
export function LetterView({ letter: l }: { letter: Letter }) {
  const name = LETTER_NAMES[l.kind];
  const contact = [l.school.phone && `Phone ${l.school.phone}`, l.school.email, l.school.board && `${l.school.board}${l.school.affiliationNumber ? ` Affiliation ${l.school.affiliationNumber}` : ""}`].filter(Boolean);
  return (
    <article className="report-card compact letter-sheet" aria-label={`${name} ${l.number}`}>
      <header>
        {l.school.logoUrl && <img src={`${API_URL}${l.school.logoUrl}`} alt="" />}
        <div>
          <h1>{l.school.name}</h1>
          {l.school.address && <p style={{ margin: 0 }}>{l.school.address}</p>}
          {contact.length > 0 && (
            <p className="small" style={{ margin: 0 }}>
              {contact.join(" · ")}
            </p>
          )}
        </div>
      </header>
      {l.status === "cancelled" && (
        <p className="fail" style={{ margin: "3mm 0 0", textAlign: "center", fontWeight: 700 }}>
          CANCELLED{l.cancelReason ? `: ${l.cancelReason}` : ""}
        </p>
      )}
      <div className="meta">
        <span>
          <b>No.</b> {l.number}
        </span>
        <span>
          <b>Date</b> {letterDay(l.issuedOn)}
        </span>
      </div>
      <h2 style={{ margin: "8mm 0 5mm", textDecoration: "underline", textTransform: "uppercase" }}>{name}</h2>
      <p className="letter-body">{l.body}</p>
      <div className="signs">
        {l.kind === "joining" ? <div>Signature of {l.person.name}</div> : <span />}
        <div>Principal{l.principalName ? `: ${l.principalName}` : ""}</div>
      </div>
    </article>
  );
}
