import { FeatureGate } from "../../features/FeatureGate";
import { useState } from "react";
import { Download, Link2, MessageCircle, Smartphone } from "lucide-react";
import { useDownloadPaperMutation, useSharePaperMutation } from "../../redux/api/accountsApi";
import type { PaperKind } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { whatsappLink } from "../../utils/fees";
import { Button } from "../ui/Button";
import { useToast } from "../ui/toast-context";

/**
 * What the school does with a paper (fee receipt, fee bill, salary slip, expense voucher): save it as a PDF, send the family a link on WhatsApp (the
 * school only presses Send there), tell the parents in their app, or copy the link. The link opens the PDF without signing in and stops working after
 * 30 days (docs/accounts.md). `mobile` is the number WhatsApp opens on; without it there is no WhatsApp button.
 */
export function PaperActions({
  kind,
  id,
  sub,
  fileName,
  mobile,
  message,
  tellApp = false,
  size = "md",
}: {
  kind: PaperKind;
  id: string;
  sub?: string;
  fileName: string;
  mobile?: string | null;
  /** The words that go with the link on WhatsApp ("Fee receipt for Asha, Rs. 5,000"). */
  message?: string;
  /** Fee receipts: a button that also puts the receipt in the parents' app. */
  tellApp?: boolean;
  size?: "sm" | "md";
}) {
  const [download, downloading] = useDownloadPaperMutation();
  const [share, sharing] = useSharePaperMutation();
  const [busy, setBusy] = useState<"whatsapp" | "app" | "copy" | null>(null);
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
    // The window is opened now, while the click is still happening: Safari and iPhone browsers drop a window opened after waiting for the
    // server (the link is made there), and the button would seem to do nothing. It is sent to WhatsApp once the link is here.
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    setBusy("whatsapp");
    try {
      const link = await linkFor(false);
      const text = `${message ?? "Paper from the school"}\n${link.url}`;
      const target = whatsappLink(mobile!, text);
      if (tab && !tab.closed) {
        tab.location.href = target;
      } else if (!window.open(target, "_blank", "noopener")) {
        // Nothing may be opened (a pop-up blocker): the message and its link are copied so the school can paste them in WhatsApp.
        await navigator.clipboard.writeText(text).catch(() => undefined);
        push("info", "Your browser did not open WhatsApp. The message and link are copied: paste them in WhatsApp.");
      }
    } catch (err) {
      tab?.close();
      fail(err);
    } finally {
      setBusy(null);
    }
  }

  async function onApp() {
    setBusy("app");
    try {
      const link = await linkFor(true);
      push(link.told > 0 ? "success" : "info", link.told > 0 ? `Sent to ${link.told === 1 ? "the parent's" : `${link.told} parents'`} app` : "No parent of this child uses the app yet. Send the link on WhatsApp instead.");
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
        <Button variant="outline" size={size} onClick={() => void onWhatsapp()} loading={sharing.isLoading && busy === "whatsapp"} aria-label="Send on WhatsApp">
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
    </>
  );
}
