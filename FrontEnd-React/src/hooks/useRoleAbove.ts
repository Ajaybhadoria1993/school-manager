import { useState } from "react";
import { useAskRoleChangeMutation, useGetMyRoleChangeQuery } from "../redux/api/roleChangeApi";
import { useToast } from "../components/ui/toast-context";
import type { LeaderOptions } from "../types";
import { getApiError } from "../utils/apiErrors";

/**
 * Add and Change staff: whether the chosen role is above the main admin's own (the server says), the question open for it, and the request
 * for their own role that may go with the save.
 */
export function useRoleAbove(options: LeaderOptions | undefined, role: string) {
  const { push } = useToast();
  const above = options?.adminPost ? options.roles.find((r) => r.key === role && r.above) : undefined;
  const mine = useGetMyRoleChangeQuery(undefined, { skip: !above });
  const [ask] = useAskRoleChangeMutation();
  const [open, setOpen] = useState(false);

  /** After the person is saved: a request that is refused is said, the save stays. */
  async function sendRequest(reason: string | undefined) {
    if (!reason || !above) return;
    try {
      await ask({ role: above.label, reason }).unwrap();
      push("success", "Your role change request is sent to EduCentrex");
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Saved, but your role change request was not sent. Send it from Settings.");
    }
  }

  return { above, adminPost: options?.adminPost ?? "", waiting: mine.data?.data.request?.status === "pending", open, setOpen, sendRequest };
}
