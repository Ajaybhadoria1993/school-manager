import type { Gender } from "../../types";
import { cn } from "../../utils/helpers";
import { GenderAvatar } from "./GenderAvatar";

/**
 * A round picture of a student for a list or a card: their photo when one is saved, else the drawn boy for Male, the girl for Female, a
 * plain person otherwise. `className` may change the size (the sizes are the ones of `StudentAvatar`).
 */
export function StudentFace({ gender, photo, size = "md", className }: { gender: Gender | null | undefined; photo?: string | null; size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <span aria-hidden className={cn("block shrink-0 overflow-hidden rounded-full shadow-sm ring-2 ring-surface", size === "lg" ? "size-16" : size === "md" ? "size-12" : "size-9", className)}>
      {photo ? <img src={photo} alt="" className="size-full object-cover" /> : <GenderAvatar gender={gender} />}
    </span>
  );
}
