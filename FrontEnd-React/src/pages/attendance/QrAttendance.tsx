import { useCallback, useState } from "react";
import { Printer, QrCode, RefreshCw } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { PrintPortal } from "../../components/documents/PrintPortal";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { AppModal } from "../../components/ui/AppModal";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/toast-context";
import { useGetAttendanceQrQuery, useMakeAttendanceQrMutation } from "../../redux/api/attendanceApi";
import { getApiError } from "../../utils/apiErrors";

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
      await make().unwrap();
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
                <Button variant="outline" onClick={() => setAsking(true)}>
                  <RefreshCw aria-hidden className="size-4" />
                  New QR code
                </Button>
              </div>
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
            <div style={{ fontSize: "12pt" }}>Teachers and staff: scan in the app when you come and when you leave.</div>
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
                Make new
              </Button>
            </>
          }
        >
          <p className="text-sm text-foreground">The printed QR code will stop working. Print the new one and put it up in its place.</p>
        </AppModal>
      )}
    </div>
  );
}
