import { useRemoveParentPhotoMutation, useSaveParentPhotoMutation } from "../../redux/api/documentsApi";
import type { Relation } from "../../types";
import { photoForm } from "../../utils/image";
import { ParentAvatar } from "../teachers/AdultAvatar";
import { FacePhotoPicker } from "./FacePhotoPicker";

/**
 * A parent's photo on their child's page (2026-12-27): a chosen picture is saved at once, Remove takes it away. With `canChange` false it is only
 * looked at (the drawn man or woman when there is none).
 */
export function ParentPhotoField({ studentId, guardianId, name, relation, photo, canChange }: { studentId: string; guardianId: string; name: string; relation: Relation; photo: string | null; canChange: boolean }) {
  const [save, saving] = useSaveParentPhotoMutation();
  const [remove, removing] = useRemoveParentPhotoMutation();
  return (
    <FacePhotoPicker
      name={name}
      drawn={<ParentAvatar relation={relation} />}
      photo={photo}
      busy={saving.isLoading || removing.isLoading}
      onPick={canChange ? (picture, fileName) => save({ studentId, guardianId, body: photoForm(picture, fileName) }).unwrap() : undefined}
      onRemove={canChange ? () => remove({ studentId, guardianId }).unwrap() : undefined}
    />
  );
}
