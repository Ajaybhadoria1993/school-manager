import { FAMILY_RELATIONS } from "../../constants/students";
import { SearchSelect } from "../ui/SearchSelect";

/** How two children of one number are related: the common ones in the list, any other word can be typed. */
export function FamilyRelationSelect({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const known: string[] = [...FAMILY_RELATIONS];
  return (
    <SearchSelect
      id={id}
      value={value}
      onChange={onChange}
      options={(value && !known.includes(value) ? [...known, value] : known).map((r) => ({ value: r, label: r }))}
      placeholder="Select or type the relation"
      create={{
        idle: "Type another relation",
        typed: (text) => `Use “${text}”`,
        onCreate: (text) => {
          if (text) onChange(text.slice(0, 40));
        },
        inPlace: true,
      }}
    />
  );
}
