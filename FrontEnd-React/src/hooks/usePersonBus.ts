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
export function usePersonBus(kind: PersonBusKind, id?: string, allowed = true) {
  const saved = useGetPersonBusQuery({ kind, id: id ?? "" }, { skip: !id }).data?.data.bus ?? null;
  const [edit, setEdit] = useState<PersonBusValue | null>(null);
  const [put] = useSetPersonBusMutation();
  const now: PersonBusValue = { on: !!saved, routeId: saved?.routeId ?? "" };
  // `allowed` false (a driver: they drive the bus, 2026-12-27, owner): no bus, and Save takes off one they had.
  const wanted = allowed ? edit : { on: false, routeId: "" };
  const value = wanted ?? now;
  const changed = wanted !== null && (wanted.on !== now.on || (wanted.on && wanted.routeId !== now.routeId));
  return {
    /** Whether this person may have a school bus at all (the card is not shown when not). */
    allowed,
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
