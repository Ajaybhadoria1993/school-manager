import { FeatureGate } from "../../features/FeatureGate";
import { useState } from "react";
import { Download, Link2, MessageCircle, Smartphone } from "lucide-react";
import { useDownloadPaperMutation, useSendPaperOnWhatsAppMutation, useSharePaperMutation } from "../../redux/api/accountsApi";
import type { PaperKind } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { Button } from "../ui/Button";
import { ConfirmWhatsApp } from "./ConfirmWhatsApp";
import { useToast } from "../ui/toast-context";

/** The papers that go to a parent on WhatsApp, as the question before sending names them. */
const SENT_AS: Partial<Record<PaperKind, string>> = {
  "fee-receipt": "The fee receipt",
  "fee-bill": "The fee bill",
  "fee-total": "The total receipt",
  "refund-voucher": "The voucher of the money given back",
  "event-receipt": "The event receipt",
};

/**
 * What the school does with a paper (fee receipt, fee bill, salary slip, expense voucher): save it as a PDF, send it to the parent on WhatsApp (asked
 * once more, then it goes at once, as the school's own message with the PDF: docs/whatsapp.md), tell the parents in their app, or copy the link. The link opens the PDF without
 * signing in and stops working after 30 days (docs/accounts.md). `mobile` is a parent's number; without it there is no WhatsApp button.
 */
export function PaperActions({
  kind,
  id,
  sub,
  fileName,
  mobile,
  tellApp = false,
  size = "md",
}: {
  kind: PaperKind;
  id: string;
  sub?: string;
  fileName: string;
  mobile?: string | null;
  /** Fee receipts: a button that also puts the receipt in the parents' app. */
  tellApp?: boolean;
  size?: "sm" | "md";
}) {
  const [download, downloading] = useDownloadPaperMutation();
  const [share, sharing] = useSharePaperMutation();
  const [sendOnWhatsApp] = useSendPaperOnWhatsAppMutation();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<"app" | "copy" | null>(null);
  const { push } = useToast();
  const fail = (err: unknown) => push("error", getApiError(err)?.message ?? "Could not do this. Please try again.");

  async function save() {
    try {
      await download({ kind, id, sub, fallbackName: fileName }).unwrap();
    } catch (err) {
      fail(err);
    }
  }

  async function linkFor(notify: boolean) {
    return (await share({ kind, id, sub, notify }).unwrap()).data;
  }

  async function onWhatsapp() {
    const { mobile: to } = (await sendOnWhatsApp({ kind, id, sub }).unwrap()).data;
    push("success", `Sent on WhatsApp to ${to}`);
  }

  async function onApp() {
    setBusy("app");
    try {
      const link = await linkFor(true);
      push(link.told > 0 ? "success" : "info", link.told > 0 ? `Sent to ${link.told === 1 ? "the parent's" : `${link.told} parents'`} app` : "No parent of this child uses the app yet. Send it on WhatsApp instead.");
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  }

  async function onCopy() {
    setBusy("copy");
    try {
      const link = await linkFor(false);
      await navigator.clipboard.writeText(link.url);
      push("success", "Link copied. It opens for 30 days.");
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Button variant="outline" size={size} onClick={() => void save()} loading={downloading.isLoading} aria-label="Download PDF">
        <Download className="size-4" aria-hidden />
        Download
      </Button>
      {mobile && (
        <FeatureGate feature="whatsapp">
        <Button variant="outline" size={size} onClick={() => setAsking(true)} aria-label="Send on WhatsApp">
          <MessageCircle className="size-4" aria-hidden />
          WhatsApp
        </Button>
        </FeatureGate>
      )}
      {tellApp && (
        <Button variant="outline" size={size} onClick={() => void onApp()} loading={sharing.isLoading && busy === "app"} aria-label="Send to the parents' app">
          <Smartphone className="size-4" aria-hidden />
          Send to app
        </Button>
      )}
      <Button variant="outline" size={size} onClick={() => void onCopy()} loading={sharing.isLoading && busy === "copy"} aria-label="Copy link">
        <Link2 className="size-4" aria-hidden />
        Copy link
      </Button>
      {asking && mobile && <ConfirmWhatsApp what={SENT_AS[kind] ?? "This paper"} mobile={mobile} onSend={onWhatsapp} onClose={() => setAsking(false)} />}
    </>
  );
}
