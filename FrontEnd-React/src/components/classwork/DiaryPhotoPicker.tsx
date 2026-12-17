import { FeatureGate } from "../../features/FeatureGate";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { Camera, ChevronRight, Upload } from "lucide-react";
import { DIARY_FILE_ACCEPT, prepareDiaryFile } from "../../utils/diaryFiles";
import { Button } from "../ui/Button";
import { PhoneScanPanel } from "./PhoneScanPanel";

/** This device's camera, live, with one button that takes the picture. */
function CameraView({ onShot, onCancel }: { onShot: (file: File) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let stream: MediaStream | null = null;
    let gone = false;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 } } })
      .then((s) => {
        stream = s;
        if (gone) return stop();
        if (video.current) video.current.srcObject = s;
      })
      .catch(() => setError("Could not open the camera. Allow the camera for this site, or choose a file."));
    return () => {
      gone = true;
      stop();
    };
  }, []);

  function shoot() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")?.drawImage(v, 0, 0);
    canvas.toBlob((blob) => blob && onShot(new File([blob], "photo.jpg", { type: "image/jpeg" })), "image/jpeg", 0.9);
  }

  return (
    <div className="space-y-3">
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : (
        <video ref={video} autoPlay playsInline muted onLoadedMetadata={() => setReady(true)} className="max-h-[55vh] w-full rounded-xl bg-black" />
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          Close camera
        </Button>
        {!error && (
          <Button onClick={shoot} disabled={!ready}>
            <Camera className="size-4" aria-hidden />
            Capture
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * Where a photo of the class work or homework comes from: a file of this computer (browse or drag), this device's camera, or the person's
 * phone (a QR code). Whichever it is, the file is made ready and given to `onPick`; nothing is saved here.
 */
export function DiaryPhotoPicker({ onPick }: { onPick: (file: File) => void }) {
  const [camera, setCamera] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const shoot = useRef<HTMLInputElement>(null);

  async function take(file: File | undefined) {
    if (!file) return;
    setError("");
    try {
      onPick(await prepareDiaryFile(file));
    } catch (err) {
      setCamera(false);
      setError(err instanceof Error ? err.message : "Could not read this file.");
    }
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    void take(e.dataTransfer.files[0]);
  }

  /** A browser gives the live camera only to a secure page (https or localhost); elsewhere the phone's own camera screen is asked for. */
  const openCamera = () => (typeof navigator.mediaDevices?.getUserMedia === "function" ? setCamera(true) : shoot.current?.click());

  if (camera) {
    // The camera stays until the picture is taken in: the window then closes, with no new QR code made on the way.
    return <CameraView onShot={(file) => void take(file)} onCancel={() => setCamera(false)} />;
  }

  return (
    <FeatureGate feature="photoUpload" className="block">
    <div className="space-y-3">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border border-dashed px-4 py-6 text-center ${over ? "border-primary bg-primary-soft" : "border-border bg-surface-muted"}`}
      >
        <Upload className="size-5 text-foreground-muted" aria-hidden />
        <span className="text-sm font-semibold text-foreground">
          Drag your file here, or <span className="text-primary underline underline-offset-4">browse</span>
        </span>
        <span className="text-xs text-foreground-muted">JPG, PNG, WebP or PDF</span>
        <input
          type="file"
          accept={DIARY_FILE_ACCEPT}
          aria-label="Choose a photo or PDF"
          className="sr-only"
          onChange={(e) => {
            void take(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      <button type="button" onClick={openCamera} aria-label="Take a photo" className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface p-3 text-left hover:border-primary/40">
        <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary">
          <Camera className="size-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-foreground">Take a photo</span>
          <span className="block text-xs text-foreground-muted">Use this device&apos;s camera</span>
        </span>
        <ChevronRight className="size-4 text-foreground-muted" aria-hidden />
      </button>
      <input ref={shoot} type="file" accept="image/*" capture="environment" className="hidden" tabIndex={-1} aria-hidden onChange={(e) => void take(e.target.files?.[0])} />
      <PhoneScanPanel onFile={(file) => void take(file)} />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
    </FeatureGate>
  );
}
