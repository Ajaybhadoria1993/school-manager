import type { Gender } from "../../types";
import { cn } from "../../utils/helpers";
import { ZoomPhoto } from "../ui/ZoomPhoto";
import { GenderAvatar } from "./GenderAvatar";

/**
 * A round picture of a student for a list or a card: their photo when one is saved, else the drawn boy for Male, the girl for Female, a
 * plain person otherwise. `className` may change the size (the sizes are the ones of `StudentAvatar`). A photo opens large when it is
 * clicked (2026-12-27), without opening the row or the card it is in.
 */
export function StudentFace({ gender, photo, name, size = "md", className }: { gender: Gender | null | undefined; photo?: string | null; /** Whose face: the title of the large photo. */ name?: string; size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <span aria-hidden={photo ? undefined : true} className={cn("block shrink-0 overflow-hidden rounded-full shadow-sm ring-2 ring-surface", size === "lg" ? "size-16" : size === "md" ? "size-12" : "size-9", className)}>
      {photo ? <ZoomPhoto src={photo} alt={name ? `Photo of ${name}` : "Photo"} title={name ?? "Photo"} /> : <GenderAvatar gender={gender} />}
    </span>
  );
}
