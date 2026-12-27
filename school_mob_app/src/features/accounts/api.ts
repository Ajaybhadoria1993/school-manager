import { authedApi, unwrap } from '@/core/network/apiClient';
import { saveFromLink } from '@/core/services/downloads';
import type { FeeAccount } from './model';

export type PaperKind =
  | 'fee-receipt'
  | 'fee-bill'
  | 'fee-total'
  | 'refund-voucher'
  | 'subscription-receipt'
  | 'salary-slip'
  | 'expense-voucher'
  | 'event-receipt';

/** A paper the school hands out as a PDF (docs/accounts.md): which one, and who it may be sent to. */
export interface PaperRef {
  kind: PaperKind;
  id: string;
  /** The paper's own number, said by its Download button where a list has many. */
  number?: string;
  /** The year of a fee bill. */
  sub?: string;
  /** A parent's mobile: without one there is no WhatsApp button. */
  mobile?: string | null;
  /** Fee receipts: also put it in the parents' app. */
  tellApp?: boolean;
}

export interface SharedPaper {
  url: string;
  expiresAt: string;
  fileName: string;
  told: number;
}

/** A link that opens the PDF without signing in (30 days); `notify` also tells the parents in their app. */
export async function sharePaper(
  paper: Pick<PaperRef, 'kind' | 'id' | 'sub'>,
  notify = false,
): Promise<SharedPaper> {
  const res = await authedApi.post(
    `/accounts/papers/${paper.kind}/${paper.id}/share`,
    { sub: paper.sub, notify },
  );
  return unwrap<SharedPaper>(res.data);
}

/** Saves the PDF into the phone's Downloads; gives true when the phone's own downloader took it. */
export async function downloadPaper(paper: PaperRef): Promise<boolean> {
  const link = await sharePaper(paper);
  return saveFromLink(link.url, link.fileName);
}

/** The day book of some days as a PDF, saved the same way (its link works for one day). */
export async function downloadDayBook(
  from: string,
  to: string,
): Promise<boolean> {
  const res = await authedApi.post('/accounts/day-book/share', { from, to });
  const link = unwrap<SharedPaper>(res.data);
  return saveFromLink(link.url, link.fileName);
}

/** The server waits for WhatsApp, which may take a PDF slowly: longer than the app's usual wait. */
const WHATSAPP_WAIT_MS = 90_000;

/** Sends the paper to the child's parent on WhatsApp, at once; gives the number it went to. */
export async function whatsappPaper(paper: PaperRef): Promise<string> {
  const res = await authedApi.post(
    `/accounts/papers/${paper.kind}/${paper.id}/whatsapp`,
    { sub: paper.sub },
    { timeout: WHATSAPP_WAIT_MS },
  );
  return unwrap<{ mobile: string }>(res.data).mobile;
}

/** Asks the parent for the fee due, on WhatsApp, at once; gives the number it went to. */
export async function remindOnWhatsApp(studentId: string): Promise<string> {
  const res = await authedApi.post(
    `/fees/students/${studentId}/remind`,
    {},
    { timeout: WHATSAPP_WAIT_MS },
  );
  return unwrap<{ mobile: string }>(res.data).mobile;
}

/** Tells the parents in their app; gives how many parents heard. */
export async function tellApp(paper: PaperRef): Promise<number> {
  return (await sharePaper(paper, true)).told;
}

export const accountsApi = {
  async collect(
    studentId: string,
    body: {
      amount: number;
      paidOn: string;
      mode: string;
      reference?: string;
      note?: string;
      yearId?: string;
      key?: string;
      once?: boolean;
      advance?: boolean;
      /** A late fee on one fee that is late on the day paid: added with this payment. */
      lateFee?: { lineId: string; amount: number };
    },
  ) {
    const res = await authedApi.post(
      `/fees/students/${studentId}/payments`,
      body,
    );
    return unwrap<{ receiptId: string }>(res.data);
  },
  /** The student's fee account: of the running year, or of an earlier one. */
  async account(studentId: string, yearId?: string) {
    const res = await authedApi.get(
      `/fees/students/${studentId}`,
      yearId ? { params: { yearId } } : undefined,
    );
    return unwrap<FeeAccount>(res.data);
  },
  /** A cheque or a demand draft the bank paid: its money goes on the fees. */
  async clear(studentId: string, paymentId: string) {
    await authedApi.post(
      `/fees/students/${studentId}/payments/${paymentId}/clear`,
      {},
    );
  },
  /** One that came back: the receipt is cancelled, and the charge (if any) is added to the fees. */
  async bounce(
    studentId: string,
    paymentId: string,
    body: { reason: string; charge: number | null },
  ) {
    await authedApi.post(
      `/fees/students/${studentId}/payments/${paymentId}/bounce`,
      body,
    );
  },
  /** The school lets a late fine go, saying why. */
  async waiveFine(studentId: string, lineId: string, reason: string) {
    await authedApi.put(`/fees/students/${studentId}/fines/${lineId}/waive`, {
      reason,
    });
  },
  async addExpense(body: Record<string, unknown>) {
    const res = await authedApi.post('/expenses', body);
    return unwrap<{ id: string; number: string }>(res.data);
  },
  async paySlip(
    id: string,
    body: { paidOn: string; mode: string; reference?: string },
  ) {
    const res = await authedApi.post(`/payroll/slips/${id}/pay`, body);
    return unwrap<{ id: string }>(res.data);
  },
  async payMonth(
    month: string,
    body: { paidOn: string; mode: string; reference?: string },
  ) {
    const res = await authedApi.post(`/payroll/months/${month}/pay`, body);
    return unwrap<{ paid: number }>(res.data);
  },
  async makeSlips(month: string) {
    const res = await authedApi.post(`/payroll/months/${month}/generate`, {});
    return unwrap<{
      made: number;
      updated: number;
      kept: number;
      without: string[];
    }>(res.data);
  },
  async options() {
    const res = await authedApi.get('/expenses/options');
    return unwrap<{
      heads: string[];
      modes: string[];
      vendors: { id: string; name: string }[];
    }>(res.data);
  },
};
