import jwt from "jsonwebtoken";
import { env } from "../../../config/env";
import { ApiError } from "../../../utils/ApiError";
import { PAPER_KINDS, SHARE_DAYS, type PaperKind } from "../constants";

/** What a link to a paper names: the school, the kind of paper and which one (`sub` is a second id some papers need: a bill's year). */
export interface PaperRef {
  school: string;
  kind: PaperKind;
  id: string;
  sub?: string;
}

const LINK_INVALID = () => ApiError.notFound("This link has expired or is not right. Ask the school to send it again.", "LINK_INVALID");

/** The signed text of a link. It carries the school, so the paper is read for that school only; it expires after SHARE_DAYS. */
export function signPaper(ref: PaperRef, days = SHARE_DAYS): { token: string; expiresAt: Date } {
  const token = jwt.sign({ typ: "paper", t: ref.school, k: ref.kind, i: ref.id, ...(ref.sub ? { s: ref.sub } : {}) }, env.jwtSecret, { expiresIn: `${days}d` });
  return { token, expiresAt: new Date(Date.now() + days * 86_400_000) };
}

/** The paper a link names, or a "not valid" answer (never says why: expired, changed, or made for nothing). */
export function readPaper(token: string): PaperRef {
  try {
    const p = jwt.verify(token, env.jwtSecret) as { typ?: string; t?: string; k?: string; i?: string; s?: string };
    if (p.typ !== "paper" || !p.t || !p.i || !PAPER_KINDS.includes(p.k as PaperKind)) throw LINK_INVALID();
    return { school: p.t, kind: p.k as PaperKind, id: p.i, ...(p.s ? { sub: p.s } : {}) };
  } catch {
    throw LINK_INVALID();
  }
}
