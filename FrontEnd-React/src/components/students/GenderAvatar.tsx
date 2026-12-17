import type { Gender } from "../../types";
import { cn } from "../../utils/helpers";
import { avatarKind, type AvatarKind } from "./avatarKind";

// The colours are fixed on purpose: this is a drawing (like a photo), so it does not follow the theme and has no tokens of its own.
const SKIN = "#E3B48D";
const SKIN_SHADE = "#CC9870";
const INK = "#2A1F1A";
const BLAZER = "#1E3A6B";
const SHIRT = "#F8FAFC";

const LOOK: Record<AvatarKind, { back: string; glow: string; hair: string; accent: string }> = {
  boy: { back: "#DCEAFB", glow: "#EEF5FE", hair: "#2A1F1A", accent: "#B83B3B" },
  girl: { back: "#FBE3EC", glow: "#FDF1F6", hair: "#35261D", accent: "#C2416B" },
  neutral: { back: "#E4EAF2", glow: "#F1F4F9", hair: "#4A5568", accent: "#64748B" },
};

/**
 * The drawn face shown where a student has no photo: a boy for Male, a girl for Female, a plain person otherwise, each in a school
 * blazer. It fills the round or square box it is put in (the box clips it), so the caller sets the size.
 */
export function GenderAvatar({ gender, className }: { gender: Gender | null | undefined; className?: string }) {
  const kind = avatarKind(gender);
  const look = LOOK[kind];
  return (
    <svg viewBox="0 0 96 96" aria-hidden data-avatar={kind} className={cn("size-full", className)} preserveAspectRatio="xMidYMid slice">
      <rect width="96" height="96" fill={look.back} />
      <circle cx="48" cy="46" r="36" fill={look.glow} />

      {/* The girl's hair behind the head and the shoulders. */}
      {kind === "girl" && <path d="M27 46c-3-21 7-32 21-32s24 11 21 32c1 12 4 20 7 25-8 2-13-1-15-6H35c-2 5-7 8-15 6 3-5 6-13 7-25z" fill={look.hair} />}

      {/* The blazer, the shirt with its collar, and the tie (or the ribbon). */}
      <path d="M6 96c1-20 15-30 42-30s41 10 42 30z" fill={BLAZER} />
      <path d="M37 66l11 21 11-21z" fill={SHIRT} />
      <path d="M36 65l12 7-3 11zM60 65l-12 7 3 11z" fill="#E2E8F0" />
      {kind === "boy" && <path d="M45 74h6l2.5 16-5.5 4-5.5-4z" fill={look.accent} />}
      {kind === "girl" && <path d="M48 77l-7-4v8zM48 77l7-4v8z" fill={look.accent} />}
      {kind === "neutral" && <path d="M45 74h6l2.5 16-5.5 4-5.5-4z" fill={look.accent} />}

      {/* Neck, ears and face. */}
      <rect x="41" y="55" width="14" height="14" rx="5" fill={SKIN_SHADE} />
      <circle cx="30.5" cy="45" r="4" fill={SKIN} />
      <circle cx="65.5" cy="45" r="4" fill={SKIN} />
      <ellipse cx="48" cy="42" rx="17" ry="19.5" fill={SKIN} />

      {/* Hair on the head. */}
      {kind === "boy" && <path d="M30 43c-2.5-19 7-29 19-29s21 10 18 29c-1.5-7-4-11-8-14-9 3-19 3-29 14z" fill={look.hair} />}
      {kind === "girl" && <path d="M31 41c1-14 8-20 17-20s16 6 17 20c-6-3-11-9-17-11-5 4-11 9-17 11z" fill={look.hair} />}
      {kind === "neutral" && <path d="M30.5 41c-1-15 7-24 17.5-24s18.5 9 17.5 24c-3-5-8-8-17.5-8s-14.5 3-17.5 8z" fill={look.hair} />}

      {/* Eyebrows, eyes, nose and a calm smile. */}
      <path d="M36.5 38.5c2-1.5 4.5-1.5 6.5-.5M53 38c2-1 4.5-1 6.5.5" fill="none" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
      <ellipse cx="40" cy="44" rx="1.8" ry="2.3" fill={INK} />
      <ellipse cx="56" cy="44" rx="1.8" ry="2.3" fill={INK} />
      <circle cx="40.6" cy="43.2" r=".6" fill="#fff" />
      <circle cx="56.6" cy="43.2" r=".6" fill="#fff" />
      <path d="M48 46.5c-.8 2.5-1.5 4-.5 5 .6.5 1.8.5 2.2 0" fill="none" stroke={SKIN_SHADE} strokeWidth="1.2" strokeLinecap="round" />
      <path d="M42.5 54.5c3.5 3 7.5 3 11 0" fill="none" stroke="#9A4B3C" strokeWidth="1.6" strokeLinecap="round" />
      {kind === "girl" && (
        <>
          <circle cx="37" cy="51" r="3" fill="#F2A7A0" opacity=".35" />
          <circle cx="59" cy="51" r="3" fill="#F2A7A0" opacity=".35" />
        </>
      )}
    </svg>
  );
}
