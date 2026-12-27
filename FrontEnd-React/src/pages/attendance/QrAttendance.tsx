import { useCallback, useEffect, useState } from "react";
import { MapPin, MousePointerClick, Printer, QrCode, RefreshCw } from "lucide-react";
import { Link } from "react-router";
import { QRCodeSVG } from "qrcode.react";
import { PrintPortal } from "../../components/documents/PrintPortal";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { AppModal } from "../../components/ui/AppModal";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/toast-context";
import { useGetAttendanceQrQuery, useMakeAttendanceQrMutation, useSetAttendanceRuleMutation } from "../../redux/api/attendanceApi";
import type { AttendanceMethod, AttendanceQr } from "../../types/attendance";
import { getApiError } from "../../utils/apiErrors";
import { cn, formatDate } from "../../utils/helpers";
import { LeaveGuard } from "../../components/ui/LeaveGuard";

const WAYS: { key: AttendanceMethod; label: string; line: string; icon: typeof QrCode }[] = [
  { key: "button", label: "I am present button", line: "They press the button in the app or on the website.", icon: MousePointerClick },
  { key: "qr", label: "Scan the QR code", line: "They scan this QR at school with the app. The button goes away.", icon: QrCode },
];

/**
 * How the school's teachers and staff mark their attendance (2026-12-08, asked for: "admin bataye QR scan se attendance rahe ya button se; QR
 * mein jaate time scan bhi chahiye ya nahi"). One way at a time; changed with Save.
 */
function AttendanceWayCard({ qr }: { qr: AttendanceQr }) {
  const [method, setMethod] = useState<AttendanceMethod>(qr.method);
  const [scanOut, setScanOut] = useState(qr.scanOut);
  const [save, { isLoading: saving }] = useSetAttendanceRuleMutation();
  const toast = useToast();
  useEffect(() => {
    setMethod(qr.method);
    setScanOut(qr.scanOut);
  }, [qr.method, qr.scanOut]);
  const changed = method !== qr.method || (method === "qr" && scanOut !== qr.scanOut);

  async function saveWay() {
    try {
      await save({ method, scanOut }).unwrap();
      toast.push("success", method === "qr" ? "Teachers and staff now scan the QR code." : "Teachers and staff now press I am present.", "Saved");
    } catch (error) {
      toast.push("error", getApiError(error)?.message ?? "Try again.", "Could not save");
    }
  }

  return (
    <Card className="mx-auto max-w-md space-y-4 p-5">
      <LeaveGuard when={changed} />
      <h2 className="text-section-heading">How teachers and staff mark attendance</h2>
      <div role="radiogroup" aria-label="How teachers and staff mark attendance" className="grid gap-2">
        {WAYS.map((way) => (
          <button
            key={way.key}
            type="button"
            role="radio"
            aria-checked={method === way.key}
            onClick={() => setMethod(way.key)}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-left",
              method === way.key ? "border-primary bg-primary-soft" : "border-border bg-surface hover:bg-surface-muted"
            )}
          >
            <way.icon aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
            <span>
              <span className="block text-sm font-bold text-foreground">{way.label}</span>
              <span className="block text-xs text-foreground-muted">{way.line}</span>
            </span>
          </button>
        ))}
      </div>
      {method === "qr" && (
        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-foreground">
          <input type="checkbox" className="size-4 accent-primary" checked={scanOut} onChange={(e) => setScanOut(e.target.checked)} />
          Scan again when leaving (keeps the time they left)
        </label>
      )}
      <p className="flex items-start gap-2 rounded-xl bg-surface-muted p-3 text-xs text-foreground-muted">
        <MapPin aria-hidden className="mt-px size-4 shrink-0 text-primary" />
        <span>
          {qr.pinSet
            ? `Either way, they can mark only within ${qr.withinMetres} m of the school's map pin, with location on. `
            : "The school has no map pin, so they can mark from anywhere. "}
          <Link to="/settings?tab=school" className="font-semibold text-primary underline">
            {qr.pinSet ? "Check the pin" : "Set the pin"}
          </Link>
        </span>
      </p>
      <div className="flex justify-end">
        <Button loading={saving} disabled={!changed} onClick={() => void saveWay()}>
          Save
        </Button>
      </div>
    </Card>
  );
}

const SCAN_WORDS = "Scan to mark your attendance";

/**
 * Attendance > QR code (`/attendance/qr`, 2026-12-05): the school's own QR, to print and put at the gate. Teachers and staff scan it with the
 * app when they come and when they leave; their times show on the Teacher and Staff sheets. A school with branches has one for each.
 */
export default function QrAttendancePage() {
  const res = useGetAttendanceQrQuery();
  const [make, { isLoading: making }] = useMakeAttendanceQrMutation();
  const [asking, setAsking] = useState(false);
  const [printing, setPrinting] = useState(false);
  const printed = useCallback(() => setPrinting(false), []);
  const toast = useToast();
  const qr = res.data?.data;

  async function generate() {
    try {
      const made = await make().unwrap();
      if (made.data.newCodeAskedAt) toast.push("success", "Your old QR code works until it is approved.", "Request sent");
      setAsking(false);
    } catch (error) {
      toast.push("error", getApiError(error)?.message ?? "Try again.", "Could not make the QR code");
    }
  }

  return (
    <div className="space-y-6">
      <StudentFormHeader title="QR attendance" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      {!qr ? (
        res.isFetching ? (
          <Skeleton className="mx-auto h-96 max-w-md rounded-2xl" />
        ) : (
          <Card className="px-5 py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the QR code."}</Card>
        )
      ) : (
        <>
        <AttendanceWayCard qr={qr} />
        <Card className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-8 text-center">
          <div>
            <h2 className="text-section-heading">{qr.schoolName}</h2>
            {qr.branchName && <p className="text-sm font-semibold text-foreground-muted">{qr.branchName}</p>}
          </div>
          {qr.code ? (
            <>
              <div role="img" aria-label={`Attendance QR code of ${qr.schoolName}`} className="rounded-2xl border border-border bg-white p-4">
                <QRCodeSVG value={qr.code} size={240} level="M" marginSize={0} />
              </div>
              <p className="text-sm font-semibold text-foreground">{SCAN_WORDS}</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => setPrinting(true)}>
                  <Printer aria-hidden className="size-4" />
                  Print
                </Button>
                {!qr.newCodeAskedAt && (
                  <Button variant="outline" onClick={() => setAsking(true)}>
                    <RefreshCw aria-hidden className="size-4" />
                    New QR code
                  </Button>
                )}
              </div>
              {qr.newCodeAskedAt && (
                <p role="status" className="rounded-xl bg-warning-soft p-3 text-xs font-semibold text-warning">
                  New QR code asked on {formatDate(qr.newCodeAskedAt)}. It is waiting for approval; this one works until then.
                </p>
              )}
            </>
          ) : (
            <>
              <QrCode aria-hidden className="size-24 text-foreground-muted/40" />
              <Button loading={making} onClick={generate}>
                Make QR code
              </Button>
            </>
          )}
        </Card>
        </>
      )}
      {printing && qr?.code && (
        <PrintPortal onDone={printed}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8mm", paddingTop: "15mm", textAlign: "center" }}>
            <div>
              <div style={{ fontSize: "24pt", fontWeight: 700 }}>{qr.schoolName}</div>
              {qr.branchName && <div style={{ fontSize: "16pt" }}>{qr.branchName}</div>}
            </div>
            <QRCodeSVG value={qr.code} size={520} level="M" marginSize={2} style={{ width: "140mm", height: "140mm" }} />
            <div style={{ fontSize: "18pt", fontWeight: 600 }}>{SCAN_WORDS}</div>
            <div style={{ fontSize: "12pt" }}>{qr.scanOut ? "Teachers and staff: scan in the app when you come and when you leave." : "Teachers and staff: scan in the app when you come."}</div>
          </div>
        </PrintPortal>
      )}
      {asking && (
        <AppModal
          title="New QR code"
          icon={RefreshCw}
          busy={making}
          size="sm"
          onClose={() => setAsking(false)}
          footer={
            <>
              <Button variant="outline" disabled={making} onClick={() => setAsking(false)}>
                Cancel
              </Button>
              <Button loading={making} onClick={generate}>
                Send request
              </Button>
            </>
          }
        >
          <p className="text-sm text-foreground">
            EduCentrex has to approve a new QR code. Your printed one keeps working until then. After approval it stops working: print the new one and put it up in its place.
          </p>
        </AppModal>
      )}
    </div>
  );
}
