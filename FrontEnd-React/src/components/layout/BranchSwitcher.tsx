import { useNavigate } from "react-router";
import { Building2 } from "lucide-react";
import { useMedium } from "../../hooks/useMedium";
import { HeaderMenu, MenuRow } from "./HeaderMenu";

/**
 * Which branch of the school is open, in the top bar, before the medium: "Vijay Nagar", "Palasia". The pointer resting on the box (or on a
 * row) shows the branch's address, and every row says it under the name. Each branch runs on its own (its own classes, students,
 * timetable), so moving opens its first medium and goes to the dashboard. A school with one branch shows nothing here.
 */
export function BranchSwitcher() {
  const { branches, branch, choose } = useMedium();
  const navigate = useNavigate();
  if (branches.length === 0 || !branch) return null;

  return (
    <HeaderMenu icon={Building2} label={branch.name} title={branch.address} ariaLabel="Branch" menuLabel="Branches" caption="Switch branch" width="w-80">
      {(close) =>
        branches.map((b) => (
          <MenuRow
            key={b.key}
            icon={Building2}
            selected={b.key === branch.key}
            title={b.address}
            onClick={() => {
              close();
              if (b.key === branch.key) return;
              choose(b.firstSide.id);
              navigate("/dashboard");
            }}
          >
            <span className="block truncate">{b.name}</span>
            {/* The whole address, on as many lines as it takes: it is what tells one branch from another. */}
            {b.address && <span className="block whitespace-normal text-xs font-normal leading-snug text-foreground-muted">{b.address}</span>}
          </MenuRow>
        ))
      }
    </HeaderMenu>
  );
}
