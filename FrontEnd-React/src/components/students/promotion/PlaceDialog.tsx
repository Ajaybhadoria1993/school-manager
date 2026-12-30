import { useState } from "react";
import { DoorOpen } from "lucide-react";
import { Button } from "@heroui/react";
import type { Promotion, PromotionChange, PromotionEntry } from "../../../types";
import { needsStream } from "../../../utils/classNumber";
import { cn } from "../../../utils/helpers";
import { nextClasses, oddMove, usualSection } from "../../../utils/promotion";
import { AppModal, CancelButton } from "../../ui/AppModal";
import { Field } from "../../ui/Field";
import { Select } from "../../ui/Select";
import type { PromotionEditor } from "./usePromotionEdits";

/**
 * The class and the section one student goes to next year: a class further up (a double promotion), another section, or their own class
 * again (they stay). It changes the line on the page; Save changes keeps it.
 */
export function PlaceDialog({ promotion, entry, editor, onClose }: { promotion: Promotion; entry: PromotionEntry; editor: PromotionEditor; onClose: () => void }) {
  const stays = editor.outcomeOf(entry) === "retain";
  const [classId, setClassId] = useState(stays ? entry.from.classId : editor.classOf(entry));
  const [sectionId, setSectionId] = useState(() => editor.sectionOf(entry) || usualSection(promotion, entry, classId));
  const classes = nextClasses(promotion);
  const places = classes.find((c) => c.target.classId === classId)?.places.filter((p) => p.name !== null) ?? [];
  const className = promotion.targets.find((t) => t.classId === classId)?.className ?? "";
  const odd = oddMove(promotion.targets, entry.from.classId, classId);
  const year = promotion.toYear.name;

  function choose(id: string) {
    setClassId(id);
    setSectionId(usualSection(promotion, entry, id));
  }

  function use() {
    const section = places.length > 0 && sectionId ? { sectionId } : {};
    const to: Omit<PromotionChange, "studentId"> = odd?.why === "same" ? { outcome: "retain", ...section } : { outcome: "promote", classId, ...section };
    editor.change([{ studentId: entry.studentId, ...to }]);
    onClose();
  }

  return (
    <AppModal
      title={`Where should ${entry.name} go?`}
      icon={DoorOpen}
      asks={false}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} />
          <Button variant="primary" onPress={use}>
            {odd?.why === "same" ? `Stay in ${className}` : `Send to ${className}`}
          </Button>
        </>
      }
    >
      <Field id="place-class" label={`Class in ${year}`} hint={`Currently in ${entry.from.className}.`}>
        <Select id="place-class" value={classId} options={promotion.targets.filter((t) => t.classId === entry.from.classId || !needsStream(t.className)).map((t) => ({ value: t.classId, label: t.className }))} onChange={choose} />
      </Field>
      {places.length > 1 && (
        <Field id="place-section" label="Section" hint="Student counts are from the last save.">
          <Select
            id="place-section"
            value={sectionId}
            options={places.map((p) => ({ value: p.id, label: `${p.name} (${p.students} ${p.students === 1 ? "student" : "students"}${p.seats === null ? "" : `, ${p.seats} seats`})` }))}
            onChange={setSectionId}
          />
        </Field>
      )}
      {odd && (
        <p role="status" className={cn("text-sm font-semibold", odd.why === "lower" ? "text-danger" : "text-warning")}>
          {odd.why === "same" ? `This is the same class, so ${entry.name} stays and isn't promoted.` : odd.why === "lower" ? `${className} is below ${entry.from.className}.` : `${entry.name} skips ${odd.skipped.join(", ")}.`}
        </p>
      )}
      <p className="text-sm text-foreground-muted">Don't forget to press Save changes afterwards.</p>
    </AppModal>
  );
}
