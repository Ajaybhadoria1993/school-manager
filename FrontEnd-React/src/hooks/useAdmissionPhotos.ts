import { createContext, useCallback, useMemo, useState } from "react";
import { useSaveParentPhotoMutation, useSaveStudentPhotoMutation } from "../redux/api/documentsApi";
import type { StudentDetail } from "../types";
import { photoForm } from "../utils/image";
import { isBlankGuardian, type GuardianDraft } from "../utils/students";

type Chosen = { picture: Blob; fileName: string; preview: string };

/** The key of the student's own photo; a parent's is their card's form key. */
export const STUDENT_PHOTO_KEY = "#student";

/** The photos chosen on Add student, for `StudentFields` and `GuardianFields` (absent elsewhere: no picker there, the student's page has its own). */
export interface AdmissionPhotos {
  previewOf: (key: string) => string | null;
  pick: (key: string, picture: Blob, fileName: string) => void;
  remove: (key: string) => void;
}

export const AdmissionPhotosContext = createContext<AdmissionPhotos | null>(null);

/**
 * Which saved parent of the admitted child a parent of the form is: the school's parent that was found by the number, else the one with the
 * same number, else the first one with the same relation not taken yet (a second parent may come with no number).
 */
function admittedIdOf(draft: GuardianDraft, admitted: StudentDetail["guardians"], taken: Set<string>): string | null {
  const free = admitted.filter((g) => !taken.has(g.id));
  const found = (draft.match && free.find((g) => g.id === draft.match!.id)) || (draft.mobile && free.find((g) => g.mobile === draft.mobile)) || free.find((g) => g.relation === draft.relation);
  return found?.id ?? null;
}

/**
 * The student's and the parents' photos chosen on Add student (2026-12-27): nobody is saved yet, so each picture is kept (and previewed) until the
 * child is admitted, then saved with `saveFor`. A photo that cannot be saved never undoes the admission: `saveFor` says how many failed.
 */
export function useAdmissionPhotos() {
  const [chosen, setChosen] = useState<Record<string, Chosen>>({});
  const [saveParent] = useSaveParentPhotoMutation();
  const [saveStudent] = useSaveStudentPhotoMutation();

  const pick = useCallback((key: string, picture: Blob, fileName: string) => {
    const reader = new FileReader();
    reader.onload = () => setChosen((c) => ({ ...c, [key]: { picture, fileName, preview: String(reader.result) } }));
    reader.readAsDataURL(picture);
  }, []);
  const remove = useCallback((key: string) => {
    setChosen((c) => {
      const next = { ...c };
      delete next[key];
      return next;
    });
  }, []);
  const value = useMemo<AdmissionPhotos>(() => ({ previewOf: (key) => chosen[key]?.preview ?? null, pick, remove }), [chosen, pick, remove]);

  /** Saves the student's photo and those of the parents still on the form once the child is admitted; resolves to how many could not be saved. */
  const saveFor = useCallback(
    async (student: StudentDetail, drafts: GuardianDraft[]): Promise<number> => {
      if (Object.keys(chosen).length === 0) return 0;
      const jobs: Promise<unknown>[] = [];
      let lost = 0;
      const own = chosen[STUDENT_PHOTO_KEY];
      if (own) jobs.push(saveStudent({ studentId: student.id, body: photoForm(own.picture, own.fileName) }).unwrap());
      const admitted = student.guardians ?? [];
      const taken = new Set<string>();
      // Every parent sent takes its place in turn, with a photo or not, so a photo never lands on another parent of the same relation.
      for (const draft of drafts.filter((d) => !isBlankGuardian(d))) {
        const photo = chosen[draft.key];
        const guardianId = admittedIdOf(draft, admitted, taken);
        if (guardianId) taken.add(guardianId);
        if (!photo) continue;
        if (!guardianId) {
          lost += 1;
          continue;
        }
        jobs.push(saveParent({ studentId: student.id, guardianId, body: photoForm(photo.picture, photo.fileName) }).unwrap());
      }
      const results = await Promise.allSettled(jobs);
      return lost + results.filter((r) => r.status === "rejected").length;
    },
    [chosen, saveParent, saveStudent]
  );

  const clear = useCallback(() => setChosen({}), []);

  return { value, saveFor, clear };
}
