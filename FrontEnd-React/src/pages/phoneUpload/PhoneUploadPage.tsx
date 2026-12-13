import { useEffect, useState } from "react";
import { Camera, CircleAlert, CircleCheck, Images, Send } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";
import { useNoReferrer } from "../../hooks/useNoReferrer";
import { useGetPhoneCodeQuery, useSendFromPhoneMutation } from "../../redux/api/phoneUploadApi";
import { getApiError } from "../../utils/apiErrors";
import { DIARY_FILE_ACCEPT, prepareDiaryFile } from "../../utils/diaryFiles";

const choice = "flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 text-base font-semibold text-foreground";

/**
 * `/phone-upload#<link>`, opened on a phone by scanning the QR code on a computer. No sign-in: the code of the link is the proof, good for
 * ten minutes and one file. Take a photo (or choose one), send it, and the computer has it.
 */
export default function PhoneUploadPage() {
  useNoReferrer();
  const link = window.location.hash.slice(1);
  const code = useGetPhoneCodeQuery(link, { skip: !link });
  const [send, sending] = useSendFromPhoneMutation();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!file || file.type === "application/pdf") return setPreview("");
    const made = URL.createObjectURL(file);
    setPreview(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);

  async function choose(chosen: File | undefined) {
    if (!chosen) return;
    setError("");
    try {
      setFile(await prepareDiaryFile(chosen));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read this file.");
    }
  }

  async function go() {
    if (!file) return;
    setError("");
    try {
      await send({ link, file }).unwrap();
      setSent(true);
    } catch (err) {
      setError(getApiError(err)?.message ?? "Could not send it. Check the internet and try again.");
    }
  }

  const page = code.data?.data;
  const dead = !link ? "Scan the QR code on the computer." : code.error ? (getApiError(code.error)?.message ?? "Could not open this code. Check the internet and try again.") : null;
  const used = page?.status === "uploaded";

  const picker = (label: string, Icon: typeof Camera, props: { capture?: "environment"; accept: string }) => (
    <label className={choice}>
      <Icon className="size-5 text-primary" aria-hidden />
      {label}
      <input
        type="file"
        {...props}
        aria-label={label}
        className="sr-only"
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </label>
  );

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-4">
      <Card className="space-y-4 p-5">
        <div>
          <h1 className="text-section-heading">Send a photo</h1>
          {page?.schoolName && <p className="text-sm text-foreground-muted">{page.schoolName}</p>}
        </div>
        {sent ? (
          <p className="flex items-center gap-2 text-base font-semibold text-success">
            <CircleCheck className="size-6" aria-hidden />
            Sent. See your computer.
          </p>
        ) : dead || used ? (
          <p className="flex items-start gap-2 text-sm font-semibold text-foreground">
            <CircleAlert className="size-5 shrink-0 text-warning" aria-hidden />
            {dead ?? "A file was already sent with this code. Scan the new QR code on the computer."}
          </p>
        ) : !page ? (
          <Skeleton className="h-32 rounded-xl" />
        ) : (
          <>
            <div className="grid gap-3">
              {picker("Take a photo", Camera, { accept: "image/*", capture: "environment" })}
              {picker("Choose from phone", Images, { accept: DIARY_FILE_ACCEPT })}
            </div>
            {file && (
              <div className="space-y-3">
                {preview ? <img alt="The photo to send" src={preview} className="max-h-72 w-full rounded-xl border border-border object-contain" /> : <p className="text-sm font-semibold text-foreground">{file.name}</p>}
                <Button size="lg" className="w-full" loading={sending.isLoading} onClick={() => void go()}>
                  <Send className="size-4" aria-hidden />
                  Send to computer
                </Button>
              </div>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </Card>
    </main>
  );
}
