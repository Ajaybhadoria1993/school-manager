import { useEffect, useRef, useState } from "react";
import { Smartphone } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useClosePhoneUploadMutation, useLazyGetPhoneUploadQuery, useStartPhoneUploadMutation, useTakePhoneUploadMutation } from "../../redux/api/phoneUploadApi";
import type { PhoneUploadCode } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { fileFromBase64, phoneUploadUrl } from "../../utils/diaryFiles";
import { Badge } from "../ui/Badge";

const POLL_MS = 3000;
const mmss = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** "Scan from phone": a QR code; the picture taken on the phone lands here by itself. Closing the panel kills the code. */
export function PhoneScanPanel({ onFile }: { onFile: (file: File) => void }) {
  const [start] = useStartPhoneUploadMutation();
  const [close] = useClosePhoneUploadMutation();
  const [take] = useTakePhoneUploadMutation();
  const [check] = useLazyGetPhoneUploadQuery();
  // "New code" counts up: the effect below makes a fresh one and closes the old.
  const [round, setRound] = useState(0);
  const [code, setCode] = useState<PhoneUploadCode | null>(null);
  const [left, setLeft] = useState(0);
  const [error, setError] = useState("");
  const [received, setReceived] = useState(false);
  const give = useRef(onFile);
  give.current = onFile;

  useEffect(() => {
    let gone = false;
    let made = "";
    setCode(null);
    setError("");
    setReceived(false);
    void start()
      .unwrap()
      .then(({ data }) => {
        if (gone) return void close(data.id);
        made = data.id;
        setCode(data);
        setLeft(data.expiresInSeconds);
      })
      .catch((err) => !gone && setError(getApiError(err)?.message ?? "Could not make a QR code."));
    return () => {
      gone = true;
      if (made) void close(made);
    };
  }, [round, start, close]);

  useEffect(() => {
    if (!code) return;
    const timer = window.setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [code]);

  const expired = !!code && left === 0;

  // Ask whether the phone has sent, until it has. Our own timer, so nothing is asked once the panel is closed or the code is used.
  useEffect(() => {
    if (!code || expired || received) return;
    let stopped = false;
    const ask = () =>
      void check(code.id)
        .unwrap()
        .then(({ data }) => {
          const sent = data.file;
          if (stopped || !sent) return;
          stopped = true;
          window.clearInterval(timer);
          setReceived(true);
          void take(code.id)
            .unwrap()
            .then((base64) => give.current(fileFromBase64(base64, sent.name, sent.contentType)))
            .catch((err) => setError(getApiError(err)?.message ?? "Could not get the photo from the phone."));
        })
        // A missed answer is asked again at the next tick.
        .catch(() => undefined);
    const timer = window.setInterval(ask, POLL_MS);
    ask();
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [code, expired, received, check, take]);

  const target = code ? phoneUploadUrl(code.link) : null;

  return (
    <div className="rounded-xl border border-border bg-surface p-3">
      <div className="flex items-start gap-3">
        {target && !expired ? (
          <div role="img" aria-label="QR code to open the uploader on your phone" className="shrink-0 rounded-lg border border-border bg-white p-2">
            <QRCodeSVG value={target.url} size={112} />
          </div>
        ) : (
          <div className="grid size-32 shrink-0 place-items-center rounded-lg border border-dashed border-border text-xs text-foreground-muted">{expired ? "QR expired" : error ? "No code" : "Loading..."}</div>
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">
            <Smartphone className="size-4 text-primary" aria-hidden />
            Scan from phone
          </p>
          <p className="flex flex-wrap items-center gap-2 text-xs text-foreground-muted" aria-live="polite">
            <Badge tone={expired ? "danger" : "warning"}>{expired ? "Expired" : received ? "Received" : "Waiting"}</Badge>
            {code && !expired && <span className="tabular-nums">{`Expires in ${mmss(left)}`}</span>}
          </p>
          <button type="button" className="min-h-9 cursor-pointer text-xs font-semibold text-primary underline underline-offset-4" onClick={() => setRound((r) => r + 1)}>
            New QR code
          </button>
        </div>
      </div>
      {target?.localOnly && <p className="mt-2 text-xs text-warning">A phone cannot open “localhost”. Open this site by the computer&apos;s network address to use this.</p>}
      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
