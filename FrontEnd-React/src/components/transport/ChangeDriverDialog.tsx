import { useState } from "react";
import { UserRoundCog } from "lucide-react";
import { useGetCrewQuery, useSetDriverTodayMutation, useUpdateVehicleMutation } from "../../redux/api/transportApi";
import type { TransportRoute } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { useToast } from "../ui/toast-context";

type Kind = "today" | "forever";

/**
 * Change the driver of a route's vehicle. "Only today" is the emergency: any working driver drives it for this one day, with a reason if
 * the school wants to write one, and tomorrow the usual driver is back. "Permanently" changes the vehicle's own driver (a driver who is on no
 * other vehicle). Naming the usual driver "only today" puts everything back.
 */
export function ChangeDriverDialog({ route, onClose }: { route: TransportRoute; onClose: () => void }) {
  const vehicle = route.vehicle!;
  const usual = route.driver;
  const [kind, setKind] = useState<Kind>("today");
  const [driverId, setDriverId] = useState("");
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const crew = useGetCrewQuery({ status: "active", role: "driver" }).data?.data.items;
  const [today, savingToday] = useSetDriverTodayMutation();
  const [forever, savingForever] = useUpdateVehicleMutation();
  const { push } = useToast();
  const busy = savingToday.isLoading || savingForever.isLoading;

  const all = (crew ?? []).filter((c) => c.role === "driver" && c.isActive).sort((x, y) => x.name.localeCompare(y.name));
  const pool =
    kind === "today"
      ? all.filter((c) => c.id !== usual?.id || route.cover)
      : all.filter((c) => c.id !== usual?.id && !c.vehicle);
  const options = [{ value: "", label: "Choose a driver" }, ...pool.map((c) => ({ value: c.id, label: `${c.name} · ${c.mobile}${c.id === usual?.id ? " (usual driver)" : ""}` }))];

  async function save() {
    setProblem(null);
    setError(null);
    if (!driverId) {
      setError("Choose the driver");
      return;
    }
    try {
      if (kind === "today") {
        await today({ id: vehicle.id, driverId, reason: reason.trim() }).unwrap();
        push("success", driverId === usual?.id ? "The usual driver is back" : "Driver changed for today");
      } else {
        await forever({ id: vehicle.id, body: { driverId } }).unwrap();
        push("success", "Driver changed");
      }
      onClose();
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  return (
    <AppModal
      title={`Change driver of ${route.name}`}
      icon={UserRoundCog}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={busy}>
            Change driver
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">
        {vehicle.number} · {usual ? `driver ${usual.name}` : "no driver yet"}
      </p>
      <Field id="driver-kind" label="Change">
        <Select
          id="driver-kind"
          value={kind}
          onChange={(v) => {
            setKind(v as Kind);
            setDriverId("");
            setError(null);
          }}
          options={[
            { value: "today", label: "Only today" },
            { value: "forever", label: "Permanently" },
          ]}
        />
      </Field>
      <Field id="driver-pick" label="Driver" error={error ?? undefined}>
        <Select id="driver-pick" value={driverId} onChange={setDriverId} options={options} />
      </Field>
      {kind === "today" && (
        <Field id="driver-reason" label="Reason" optional>
          <Input id="driver-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
        </Field>
      )}
      <ModalError message={problem} />
    </AppModal>
  );
}
