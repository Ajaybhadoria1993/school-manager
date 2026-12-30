import type { PromotionStatus } from "../../../types";
import { formatDay } from "../../../utils/academicYear";
import { Card } from "../../ui/Card";
import { Steps } from "../../ui/Steps";

/**
 * Where the promotion stands (`status`: null before there is a list), for the person looking at it: whoever approves promotes in one step,
 * anyone else sends the list to the school admin.
 */
export function PromotionSteps({ status, startsOn, mayApprove }: { status: PromotionStatus | null; startsOn: string; mayApprove: boolean }) {
  const deciding = mayApprove ? [status === "submitted" ? "Approve" : "Promote"] : ["Send for approval", "School admin approves"];
  const steps = ["Make the list", "Check and save", ...deciding, `Starts on ${formatDay(startsOn)}`];
  const at = status === null ? 0 : status === "draft" ? 1 : status === "submitted" ? steps.length - 2 : steps.length - 1;
  return (
    <Card className="px-5 py-4">
      <Steps steps={steps.map((label) => ({ label }))} active={at} completed={steps.map((_, i) => i).filter((i) => i < at)} furthest={0} />
    </Card>
  );
}
