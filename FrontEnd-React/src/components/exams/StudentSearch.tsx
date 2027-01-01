import { Search } from "lucide-react";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";

/** The student search box of the Result pages, on the line with the filters. */
export function StudentSearch({ value, onChange, className, id = "result-student" }: { value: string; onChange: (value: string) => void; className?: string; id?: string }) {
  return (
    <Field id={id} label="Student" quiet className={className}>
      <span className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground-muted" aria-hidden />
        <Input id={id} type="search" placeholder="Name or admission no." className="pl-9" value={value} onChange={(e) => onChange(e.target.value)} />
      </span>
    </Field>
  );
}
