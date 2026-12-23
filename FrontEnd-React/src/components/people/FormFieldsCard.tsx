import type { ReactNode } from "react";
import { ChevronDown, Pencil, Plus, UserRoundPlus } from "lucide-react";
import { MAX_CUSTOM_FIELDS, CUSTOM_FIELD_TYPES, type CustomFieldDef } from "../../constants/studentFields";
import { cn } from "../../utils/helpers";
import { Toggle } from "../students/export/Toggle";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";

export interface FormFieldRow {
  /** The key the row is told apart by: a usual detail's, an own field's `c_` key, or one of the details the form always asks. */
  key: string;
  label: string;
  /** Always asked: its switch cannot be turned off. */
  always?: boolean;
}

export interface FormFieldSection {
  title: string;
  rows: FormFieldRow[];
}

const GRID = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,1fr)_3.25rem_6.75rem_2.25rem]";
const kindOf = (field: CustomFieldDef) => `${CUSTOM_FIELD_TYPES.find((t) => t.type === field.type)?.label ?? ""}${field.type === "choice" ? ` (${field.options.length})` : ""}`;

/**
 * Manage fields > the add form of a teacher or a staff member: what it asks, detail by detail, in sections like the form. Each detail has
 * **Asked** (the form shows the box) and **Mandatory** (the box must be answered). The school's own fields are the last section, each with
 * a pencil, and **Add your own field** opens the dialog. Nothing is saved here: the page's Save sends it.
 */
export function FormFieldsCard({
  title,
  note,
  formName,
  id,
  sections,
  own,
  isAsked,
  isRequired,
  onAsked,
  mandatory,
  onAdd,
  onEdit,
  open,
  onOpenChange,
}: {
  title: string;
  note: string;
  /** The form the fields are of, as the hints name it: "Add teacher", "Add staff". */
  formName: string;
  /** The id of the part that opens and closes. */
  id: string;
  sections: FormFieldSection[];
  /** The school's own fields: their section comes after the usual ones. */
  own: CustomFieldDef[];
  isAsked: (key: string) => boolean;
  isRequired: (key: string) => boolean;
  onAsked: (key: string, asked: boolean) => void;
  /** The Mandatory column of a row. */
  mandatory: (key: string) => ReactNode;
  onAdd: () => void;
  onEdit: (field: CustomFieldDef) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const ownByKey = new Map(own.map((f) => [f.key, f]));
  const all: FormFieldSection[] = [...sections, ...(own.length > 0 ? [{ title: "Your own fields", rows: own.map((f) => ({ key: f.key, label: f.label })) }] : [])];
  const decided = all.flatMap((s) => s.rows).filter((r) => !r.always);
  const asked = decided.filter((r) => isAsked(r.key)).length;
  const needed = decided.filter((r) => isRequired(r.key)).length;

  return (
    <Card className="overflow-hidden" role="region" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
        {/* The title opens and closes the form too; the arrow is the control a keyboard uses. */}
        <div onClick={() => onOpenChange(!open)} className="flex min-w-0 flex-1 basis-56 cursor-pointer select-none items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-deep">
            <UserRoundPlus className="size-4.5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-base font-bold text-foreground">
              {title}
              <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary-deep">
                {asked} asked · {needed} mandatory
              </span>
            </h2>
            <p className="text-xs text-foreground-muted">{note}</p>
          </div>
        </div>
        <Button variant="outline" size="sm" disabled={own.length >= MAX_CUSTOM_FIELDS} onClick={onAdd}>
          <Plus className="size-4" aria-hidden />
          Add your own field
        </Button>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          aria-label={open ? "Hide the form" : "Show the form"}
          title={open ? "Hide the form" : "Show the form"}
          onClick={() => onOpenChange(!open)}
          className={cn(
            "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
            open ? "border-primary/30 bg-primary-soft text-primary-deep" : "border-border bg-surface text-foreground-muted hover:border-primary/30 hover:text-primary-deep"
          )}
        >
          <ChevronDown className={cn("size-5 transition-transform duration-300", open && "rotate-180")} aria-hidden />
        </button>
      </div>

      {/* Opens and closes smoothly; while closed it is out of the way of the keyboard and screen readers. */}
      <div id={id} className={cn("grid transition-[grid-template-rows] duration-300 ease-out", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")} inert={!open}>
        <div className="overflow-hidden">
          <div className="grid gap-x-8 gap-y-5 border-t border-border px-4 pb-4 pt-3 sm:px-5 sm:pb-5 xl:grid-cols-2">
            {all.map((section) => (
              <section key={section.title} aria-label={section.title}>
                <div aria-hidden className={cn(GRID, "hidden px-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-foreground-muted sm:grid")}>
                  <span>{section.title}</span>
                  <span className="text-center">Asked</span>
                  <span>Mandatory</span>
                  <span />
                </div>
                <h3 className="px-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-foreground-muted sm:hidden">{section.title}</h3>
                <ul className="space-y-1.5">
                  {section.rows.map((r) => {
                    const on = r.always || isAsked(r.key);
                    const field = ownByKey.get(r.key);
                    return (
                      <li
                        key={r.key}
                        className={cn(GRID, "rounded-lg border px-2.5 py-1.5 transition-colors", on ? "border-border bg-surface" : "border-dashed border-border bg-background opacity-70")}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-foreground">{r.label}</span>
                          {field && <span className="block truncate text-[11px] font-semibold text-primary-deep">Your own field · {kindOf(field)}</span>}
                        </span>
                        <span className="flex justify-center">
                          {r.always ? (
                            <Toggle checked label={`${r.label} asked`} title="Always asked" tone="success" disabled onChange={() => undefined} />
                          ) : (
                            <Toggle checked={on} onChange={(next) => onAsked(r.key, next)} label={`${r.label} asked`} title={on ? `${formName} does not ask this` : `${formName} asks this`} tone="success" />
                          )}
                        </span>
                        <span className="col-start-1 sm:col-start-auto">{mandatory(r.key)}</span>
                        <span className="col-start-2 row-start-1 flex justify-end sm:col-start-auto sm:row-start-auto">
                          {field && (
                            <button
                              type="button"
                              aria-label={`Change ${r.label}`}
                              title="Change this field"
                              onClick={() => onEdit(field)}
                              className="flex size-7 cursor-pointer items-center justify-center rounded-md text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                            >
                              <Pencil className="size-3.5" aria-hidden />
                            </button>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}
