import { MAX_CLASS_CAPACITY } from "../../../constants/academics";
import { InfoTip } from "../../ui/Hint";
import { Input } from "../../ui/Input";
import { FIELD_TITLE } from "./fieldStyles";

/**
 * The seats of the whole class, a small box beside its name: how many students the class can take, with or without sections. Like
 * the name it only edits what the class screen's draft holds; the one Save in the header saves it. Escape puts the saved seats back.
 * A class made before seats existed (or in bulk) has none yet: its box is empty and asks for them. A wrong number only marks the box
 * (`problem`): the header says why in its one line under the boxes.
 */
export function ClassSeatsField({
  name,
  value,
  problem,
  dirty,
  unset,
  onChange,
  onRevert,
}: {
  /** The saved name of the class (the label does not change while typing). */
  name: string;
  value: string;
  problem?: string;
  dirty: boolean;
  /** The class has no seats saved yet. */
  unset: boolean;
  onChange: (value: string) => void;
  onRevert: () => void;
}) {
  return (
    <div className="w-36 shrink-0">
      <div className={`${FIELD_TITLE} flex items-center gap-1`}>
        Seats
        <InfoTip label="What are the class's seats?" className="size-4">
          How many students this whole class can take, whether or not it has sections. It is never fewer than its sections together: a section
          given more seats makes it grow. You can change the number later.
        </InfoTip>
      </div>
      <Input
        aria-label={`Seats of ${name}`}
        aria-invalid={problem ? true : undefined}
        inputMode="numeric"
        value={value}
        maxLength={String(MAX_CLASS_CAPACITY).length}
        placeholder={unset ? "Not set" : "For example 120"}
        className="font-semibold"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && dirty) {
            e.preventDefault();
            onRevert();
          }
        }}
      />
    </div>
  );
}
