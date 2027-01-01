import { useGetRequestSettingsQuery, useSaveRequestSettingsMutation } from "../../redux/api/requestsApi";
import { getApiError } from "../../utils/apiErrors";
import { Card } from "../ui/Card";
import { Switch } from "../ui/Switch";
import { useToast } from "../ui/toast-context";
import { useAsk } from "../ui/useAsk";

/**
 * On the Permissions page, for the school admin (docs/requests.md, the owner: "admin chahe to principal ko permission de de"): whether the
 * principal also accepts or declines change requests. The admin always does.
 */
export function PrincipalRequestsSwitch() {
  const res = useGetRequestSettingsQuery();
  const [save, saving] = useSaveRequestSettingsMutation();
  const { push } = useToast();
  const sure = useAsk();
  const on = res.data?.data.principalMayDecide;
  if (on === undefined) return null;

  async function flip(next: boolean) {
    try {
      await save({ principalMayDecide: next }).unwrap();
      push("success", next ? "The principal can now answer requests" : "Only you answer requests now");
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  return (
    <Card className="p-4">
      <Switch checked={on} busy={saving.isLoading} onChange={(next) => sure.ask({ say: next ? "The principal will also be able to accept and decline requests." : "The principal will no longer be able to accept or decline requests.", yes: next ? "Yes, allow" : "Yes, switch off" }, () => flip(next))}>
        Principal can accept or decline requests
      </Switch>
      {sure.dialog}
    </Card>
  );
}
