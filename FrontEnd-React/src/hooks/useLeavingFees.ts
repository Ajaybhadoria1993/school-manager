import { useState } from "react";
import { useGetLeavingQuery } from "../redux/api/feesApi";
import type { LeaveFees, PaymentMode } from "../types";
import { useCan } from "./useCan";

const twoDecimals = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The fees of one student who is about to leave, as the leaving window holds them: the month charged up to, the final fee (the server's sum
 * until the school writes its own), money given back, and what stays due. Pass null while no student is leaving (nothing is read then, and
 * nothing about fees is sent). The final fee is only for someone who may change fees; others see what the account owes as it stands.
 */
export function useLeavingFees(studentId: string | null) {
  const mayChange = useCan()("fees.manage");
  const [upTo, setUpTo] = useState<string>();
  const res = useGetLeavingQuery({ studentId: studentId ?? "", upTo }, { skip: !studentId });
  const preview = studentId ? res.data?.data : undefined;
  const fees = preview?.hasFees ? preview : null;
  const [typed, setTyped] = useState<string | null>(null);
  const [giveBack, setGiveBack] = useState(false);
  const [mode, setMode] = useState<PaymentMode>("cash");
  const [reference, setReference] = useState("");
  const [errors, setErrors] = useState<{ finalFee?: string; reference?: string }>({});

  const finalText = typed ?? (fees ? String(fees.suggested) : "");
  const written = Number(finalText);
  const decided = fees && mayChange && finalText.trim() !== "" && written >= 0 ? written : null;
  const currentDue = fees ? (decided !== null ? round2(Math.max(0, decided - fees.paid)) : fees.currentDue) : 0;
  const earlierDue = preview?.earlierDue ?? 0;
  const extra = fees && decided !== null ? round2(Math.max(0, fees.paid - fees.refunded - decided)) : 0;

  /** What is sent about the fees; null when a box needs putting right. */
  function body(): LeaveFees | null {
    if (!fees || !mayChange) return {};
    const local: typeof errors = {};
    if (finalText.trim() === "" || !(written >= 0)) local.finalFee = "Enter 0 or more";
    else if (!twoDecimals(written)) local.finalFee = "Use at most two decimals (paise)";
    const returning = giveBack && extra > 0;
    if (returning && (mode === "cheque" || mode === "dd") && !reference.trim()) local.reference = mode === "cheque" ? "Enter the cheque number" : "Enter the demand draft number";
    setErrors(local);
    if (Object.keys(local).length > 0) return null;
    return { finalFee: written, upTo: fees.upTo, ...(returning ? { refund: { mode, reference: mode === "cash" ? null : reference.trim() || null } } : {}) };
  }

  return {
    preview,
    fees,
    mayChange,
    /** The sum is still being read: nothing is sent until it is there. */
    loading: !!studentId && res.isFetching,
    failed: !!studentId && res.isError,
    month: upTo ?? fees?.upTo ?? "",
    setMonth: (month: string) => {
      setUpTo(month);
      setTyped(null);
    },
    finalText,
    setFinal: setTyped,
    currentDue,
    earlierDue,
    due: round2(currentDue + earlierDue),
    extra,
    giveBack,
    setGiveBack,
    mode,
    setMode,
    reference,
    setReference,
    errors,
    body,
  };
}

export type LeavingFeesState = ReturnType<typeof useLeavingFees>;
