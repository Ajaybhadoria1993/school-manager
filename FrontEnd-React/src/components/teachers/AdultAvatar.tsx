import type { TeacherGender } from "../../types";
import { cn } from "../../utils/helpers";
import { ZoomPhoto } from "../ui/ZoomPhoto";

// The colours are fixed on purpose: this is a drawing (like a photo), so it does not follow the theme and has no tokens of its own.
const SKIN = "#DDAA82";
const SKIN_SHADE = "#C48E66";
const INK = "#2A1F1A";

type Kind = "man" | "woman" | "neutral";

const LOOK: Record<Kind, { back: string; glow: string; hair: string; coat: string; lapel: string; inner: string }> = {
  man: { back: "#DCE6F2", glow: "#EDF2F8", hair: "#231A15", coat: "#334155", lapel: "#1F2937", inner: "#F8FAFC" },
  woman: { back: "#F3E3EA", glow: "#F9F0F4", hair: "#2B1D16", coat: "#7A2E46", lapel: "#5E2236", inner: "#FDF2F4" },
  neutral: { back: "#E4EAF2", glow: "#F1F4F9", hair: "#3F4A5A", coat: "#475569", lapel: "#334155", inner: "#F1F5F9" },
};

const kindOf = (gender: TeacherGender | null | undefined): Kind => (gender === "Male" ? "man" : gender === "Female" ? "woman" : "neutral");

/**
 * The drawn face of a grown-up (2026-12-27, the owner: "staff aur teacher ka avatar accha rakhna, bachchon jaisa nahi") where a teacher or a
 * staff member has no photo: a man for Male, a woman for Female, a plain person otherwise, in work clothes (a jacket over a shirt or a blouse),
 * not a school blazer. It fills the box it is put in (the box clips it), so the caller sets the size.
 */
export function AdultAvatar({ gender, className }: { gender: TeacherGender | null | undefined; className?: string }) {
  const kind = kindOf(gender);
  const look = LOOK[kind];
  return (
    <svg viewBox="0 0 96 96" aria-hidden data-avatar={kind} className={cn("size-full", className)} preserveAspectRatio="xMidYMid slice">
      <rect width="96" height="96" fill={look.back} />
      <circle cx="48" cy="44" r="34" fill={look.glow} />

      {/* Her hair, falling to the shoulders behind the head. */}
      {kind === "woman" && <path d="M29 42c-2-19 7-29 19-29s21 10 19 29c0 10 2 17 5 22-6 2-11 0-13-4H37c-2 4-7 6-13 4 3-5 5-12 5-22z" fill={look.hair} />}

      {/* The jacket, wide at the shoulders, its lapels, and what is under it. */}
      <path d="M4 96c2-19 16-29 44-29s42 10 44 29z" fill={look.coat} />
      <path d="M38 67l10 20 10-20z" fill={look.inner} />
      <path d="M37 67l11 20-14-6-4-12zM59 67L48 87l14-6 4-12z" fill={look.lapel} />
      {kind === "man" && (
        <>
          <path d="M42 67l6 6 6-6z" fill="#E2E8F0" />
          <path d="M46.5 72.5h3l1.8 13-3.3 3-3.3-3z" fill="#1E3A5F" />
        </>
      )}
      {kind === "woman" && <circle cx="48" cy="75" r="1.6" fill="#D4A72C" />}

      {/* Neck, ears and face: a longer neck and a narrower face than a child's. */}
      <path d="M42 52h12v13c0 3-3 5-6 5s-6-2-6-5z" fill={SKIN_SHADE} />
      <ellipse cx="32.5" cy="41" rx="3.2" ry="4.2" fill={SKIN} />
      <ellipse cx="63.5" cy="41" rx="3.2" ry="4.2" fill={SKIN} />
      <path d="M33 36c0-12 7-19 15-19s15 7 15 19c0 11-6 20-15 20s-15-9-15-20z" fill={SKIN} />
      {kind === "woman" && (
        <>
          <circle cx="32.5" cy="46" r="1.3" fill="#D4A72C" />
          <circle cx="63.5" cy="46" r="1.3" fill="#D4A72C" />
        </>
      )}

      {/* Hair on the head: a neat side parting, hair drawn back, or short and plain. */}
      {kind === "man" && <path d="M32.5 37c-1.5-14 5-22 15.5-22 9.5 0 16.5 6 15.5 21-1.5-5-3.5-8-6.5-10-6 3-15 3-21 0-2 2-3 6-3.5 11z" fill={look.hair} />}
      {kind === "woman" && <path d="M33 36c0-12 6-19 15-19s15 7 15 19c-4-6-9-10-15-11-6 1-11 5-15 11z" fill={look.hair} />}
      {kind === "neutral" && <path d="M32.5 36c-1-13 6-20 15.5-20s16.5 7 15.5 20c-3-4-8-7-15.5-7s-12.5 3-15.5 7z" fill={look.hair} />}

      {/* Eyebrows, eyes, nose and a small smile. */}
      <path d="M38 34.5c2-1.2 4.2-1.2 6 0M52 34.5c1.8-1.2 4-1.2 6 0" fill="none" stroke={INK} strokeWidth="1.5" strokeLinecap="round" />
      <ellipse cx="41" cy="39.5" rx="1.6" ry="1.9" fill={INK} />
      <ellipse cx="55" cy="39.5" rx="1.6" ry="1.9" fill={INK} />
      <path d="M48 41.5c-.8 2.5-1.3 4-.3 5 .5.4 1.6.4 2 0" fill="none" stroke={SKIN_SHADE} strokeWidth="1.2" strokeLinecap="round" />
      <path d="M43.5 50c3 2 6 2 9 0" fill="none" stroke="#8C4636" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/**
 * A round picture of a teacher or a staff member for a list: their photo when one is saved, else the drawn grown-up of their gender. The sizes
 * are those of `StudentFace`.
 */
export function PersonFace({ gender, photo, name, size = "sm", className }: { gender: TeacherGender | null | undefined; photo?: string | null; /** Whose face: the title of the large photo (2026-12-27). */ name?: string; size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <span aria-hidden={photo ? undefined : true} className={cn("block shrink-0 overflow-hidden rounded-full shadow-sm ring-2 ring-surface", size === "lg" ? "size-16" : size === "md" ? "size-12" : "size-9", className)}>
      {photo ? <ZoomPhoto src={photo} alt={name ? `Photo of ${name}` : "Photo"} title={name ?? "Photo"} /> : <AdultAvatar gender={gender} />}
    </span>
  );
}

/** A parent with no photo, drawn by relation (2026-12-27): a man for the father, a woman for the mother, a plain grown-up for a guardian, another person or no relation yet. */
export function ParentAvatar({ relation, className }: { relation: string | null | undefined; className?: string }) {
  return <AdultAvatar gender={relation === "Father" ? "Male" : relation === "Mother" ? "Female" : null} className={className} />;
}
