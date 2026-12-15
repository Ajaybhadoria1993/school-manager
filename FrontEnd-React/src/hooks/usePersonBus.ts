import { useState } from "react";
import { useGetPersonBusQuery, useSetPersonBusMutation } from "../redux/api/transportApi";
import type { PersonBusKind } from "../types";

export interface PersonBusValue {
  on: boolean;
  routeId: string;
}

/**
 * The school bus of a teacher or a staff member as a form holds it (2026-12-15, owner): what they have now (read once for a person already in
 * the school), what the person at the form has chosen, whether it differs, and `save`, which sends the one request after the person is saved.
 * Not saved on its own: the form's own Save does it, like every other box of the form.
 */
export function usePersonBus(kind: PersonBusKind, id?: string) {
  const saved = useGetPersonBusQuery({ kind, id: id ?? "" }, { skip: !id }).data?.data.bus ?? null;
  const [edit, setEdit] = useState<PersonBusValue | null>(null);
  const [put] = useSetPersonBusMutation();
  const now: PersonBusValue = { on: !!saved, routeId: saved?.routeId ?? "" };
  const value = edit ?? now;
  const changed = edit !== null && (edit.on !== now.on || (edit.on && edit.routeId !== now.routeId));
  return {
    value,
    setValue: setEdit,
    changed,
    /** Switched on with no route chosen: the form must not be saved like that. */
    missing: value.on && !value.routeId,
    /** Sends the bus of the person (a person just made has the id only now). Nothing is sent when it did not change. */
    save: async (personId: string) => {
      if (!changed) return;
      await put({ kind, id: personId, routeId: value.on ? value.routeId : null }).unwrap();
    },
  };
}
