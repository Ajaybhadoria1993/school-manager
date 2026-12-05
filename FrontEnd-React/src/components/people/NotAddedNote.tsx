import type { NotAdded } from "../../types";
import { ModalError } from "../ui/AppModal";

/** The boards or branches a person just added could not be added to, with why. Nothing when every one worked. */
export function NotAddedNote({ items }: { items?: NotAdded[] }) {
  if (!items?.length) return null;
  return <ModalError message={items.map((i) => `Not added to ${i.label}: ${i.message}`).join(" ")} />;
}
