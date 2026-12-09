import { useChangeLock } from "../../hooks/useChangeLock";
import { useGetResumeQuery, useRemoveResumeMutation, useSaveResumeMutation } from "../../redux/api/profileApi";
import { useDownloadSheetMutation } from "../../redux/api/studentsApi";
import { mayChangeNow } from "../../utils/changeRequests";
import { resumeForm } from "../../utils/resume";
import { LockedActions } from "../requests/LockedActions";
import { useConfirmUpload } from "../requests/useConfirmUpload";
import { ResumePicker } from "./ResumePicker";

/**
 * A saved teacher's resume (`teacherId`), or the signed-in teacher's own without one: uploaded and removed at once; only downloaded without
 * `canChange`. A resume given is locked (docs/requests.md): replacing or removing it takes the school admin, or a request the admin accepted.
 */
export function ResumeField({ teacherId, canChange, locked }: { teacherId?: string; canChange: boolean; locked?: boolean }) {
  const owner = teacherId ?? "mine";
  const res = useGetResumeQuery(owner);
  const [save, saving] = useSaveResumeMutation();
  const [remove, removing] = useRemoveResumeMutation();
  const [download, downloading] = useDownloadSheetMutation();
  const lock = useChangeLock(!!res.data?.data.resume);
  const confirm = useConfirmUpload();
  if (!res.data) return null;
  const resume = res.data.data.resume;
  const url = teacherId ? (`/staff/teachers/${teacherId}/resume/file` as const) : ("/profile/resume/file" as const);
  const target = { kind: "person_resume" as const, targetId: res.data.data.requestTarget ?? "", part: "resume" };
  const state = target.targetId ? lock.stateOf(target, !!resume) : "free";

  return (
    <>
      <ResumePicker
        locked={locked}
        file={resume}
        saving={saving.isLoading}
        removing={removing.isLoading}
        downloading={downloading.isLoading}
        changeOpen={mayChangeNow(state)}
        lockSlot={canChange && <LockedActions state={state} target={target} label="Resume" />}
        confirmPick={(go) => confirm.ask("the resume", go)}
        onDownload={() => download({ url, fallbackName: resume?.name ?? "resume" }).unwrap()}
        onPick={canChange ? async (file) => { await save({ owner, body: resumeForm(file) }).unwrap(); lock.refresh(); } : undefined}
        onRemove={canChange ? async () => { await remove(owner).unwrap(); lock.refresh(); } : undefined}
      />
      {confirm.dialog}
    </>
  );
}
