import { Languages } from "lucide-react";
import { useMedium } from "../../hooks/useMedium";
import { useAddStaffToMediumMutation, useGetStaffMediumsQuery } from "../../redux/api/staffApi";
import type { StaffMember } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { Block, Row } from "../teachers/DetailBlocks";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { useToast } from "../ui/toast-context";

/**
 * "Works in" on a staff member's page (like a teacher's "Teaches in"): the school's boards and branches, and where this person works. Adding
 * one gives them a record there with the login they already have, and the switch in the top bar. The school admin's to give. To take them off
 * one, open that board and make them inactive there.
 */
export function StaffMediumsBlock({ member }: { member: StaffMember }) {
  const { mediums, isAdmin } = useMedium();
  if (!isAdmin || mediums.length === 0) return null;
  return <Sides member={member} />;
}

function Sides({ member }: { member: StaffMember }) {
  const { data } = useGetStaffMediumsQuery(member.id);
  const [add, adding] = useAddStaffToMediumMutation();
  const { push } = useToast();
  const sides = data?.data.items ?? [];
  if (sides.length === 0) return null;

  const addTo = (id: string, label: string) =>
    void add({ id: member.id, mediumId: id })
      .unwrap()
      .then(
        () => push("success", `${member.name} now works in ${label}`),
        (err) => push("error", getApiError(err)?.message ?? "Could not add them.")
      );

  return (
    <Block icon={Languages} tone="primary" title="Works in" index={3}>
      {sides.map((m) => (
        <Row key={m.id} label={m.label}>
          {m.here ? (
            <Badge>This medium</Badge>
          ) : m.teaches ? (
            <Badge tone="success">Works here</Badge>
          ) : member.status !== "active" ? (
            <span className="font-normal text-foreground-muted">No</span>
          ) : (
            <Button type="button" variant="outline" size="sm" aria-label={`Add to ${m.label}`} disabled={adding.isLoading} onClick={() => addTo(m.id, m.label)}>
              Add
            </Button>
          )}
        </Row>
      ))}
    </Block>
  );
}
