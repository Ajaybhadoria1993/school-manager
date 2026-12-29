import { useState } from "react";
import { useMedium } from "../../hooks/useMedium";
import { useGetStaffWorksAlsoQuery } from "../../redux/api/staffApi";
import { useGetTeacherWorksAlsoQuery } from "../../redux/api/timetableApi";
import { SideBox } from "./SidesPicker";

/**
 * The school's other boards / branches a person still works on. Not asked for a person without a login (they are on one side only), nor for the
 * administrator of a school with one medium, who can see that there is no other.
 */
export function useWorksAlso(kind: "teacher" | "staff", id: string, hasLogin: boolean) {
  const { mediums, isAdmin } = useMedium();
  const skip = !hasLogin || (isAdmin && mediums.length === 0);
  const teacher = useGetTeacherWorksAlsoQuery(id, { skip: skip || kind !== "teacher", refetchOnMountOrArgChange: true });
  const staff = useGetStaffWorksAlsoQuery(id, { skip: skip || kind !== "staff", refetchOnMountOrArgChange: true });
  const res = kind === "teacher" ? teacher : staff;
  return { sides: res.data?.data.items ?? [], loading: res.isFetching, failed: res.isError };
}

/**
 * "Also leaving" (2026-12-29, the owner), in the question asked when a teacher leaves or a staff member is made inactive: the other boards /
 * branches they work on, each ticked to begin with. One left unticked goes on as it was, their login too. A side the asker cannot open is only named.
 */
export function useLeaveSides(kind: "teacher" | "staff", id: string, hasLogin: boolean) {
  const { current } = useMedium();
  const { sides, loading, failed } = useWorksAlso(kind, id, hasLogin);
  const [kept, setKept] = useState<string[]>([]);
  const leaving = sides.filter((s) => s.mayLeave && !kept.includes(s.id));
  const staying = sides.filter((s) => !leaving.includes(s));

  const picker =
    sides.length > 0 ? (
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-foreground">Also leaving</legend>
        <div className="flex flex-wrap gap-2.5">
          {sides.map((s) => (
            <SideBox
              key={s.id}
              id={`leave-${s.id}`}
              name={s.label}
              checked={leaving.includes(s)}
              disabled={!s.mayLeave}
              onChange={(on) => setKept(on ? kept.filter((k) => k !== s.id) : [...kept, s.id])}
            />
          ))}
        </div>
      </fieldset>
    ) : failed ? (
      <p className="text-sm text-danger">Could not check their other mediums. They leave this one only.</p>
    ) : null;

  return {
    picker,
    loading,
    /** For the request: left out when there is nothing to leave with it. */
    alsoLeave: leaving.length > 0 ? leaving.map((s) => s.id) : undefined,
    leavingNames: leaving.map((s) => s.label).join(", "),
    /** Where they go on working; empty when they leave the school altogether. */
    stayingNames: staying.map((s) => s.label).join(", "),
    /** The open side, named only for a person who works on another too. */
    here: sides.length > 0 ? (current ? (current.branch ? `${current.branch.name} · ${current.label}` : current.label) : "this medium") : null,
  };
}
