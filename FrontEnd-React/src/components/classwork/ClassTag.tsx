import type { ReactNode } from "react";

/** The class a test is of, standing out in a list or at the top of its page. */
export function ClassTag({ children }: { children: ReactNode }) {
  return <span className="inline-flex rounded-lg bg-primary-soft px-2.5 py-1 text-sm font-bold text-primary-deep">{children}</span>;
}
