import type { Gender } from "../../types";

export type AvatarKind = "boy" | "girl" | "neutral";

/** Which picture a student with no photo gets: a boy for Male, a girl for Female, a plain person for Other or when the gender is not known. */
export function avatarKind(gender: Gender | null | undefined): AvatarKind {
  return gender === "Male" ? "boy" : gender === "Female" ? "girl" : "neutral";
}
