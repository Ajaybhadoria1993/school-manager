import { useState } from "react";
import { Button as HeroButton } from "@heroui/react";
import { Download, KeyRound, LoaderCircle } from "lucide-react";
import { useParentLogins, type ParentLoginsRun } from "../../../hooks/useParentLogins";
import { useDownloadSheetMutation } from "../../../redux/api/studentsApi";
import type { ParentLoginsTarget } from "../../../types";
import { plural } from "../../../utils/academics";
import { getApiError } from "../../../utils/apiErrors";
import { AppModal, ModalError } from "../../ui/AppModal";
import { Button } from "../../ui/Button";
import { useToast } from "../../ui/toast-context";

/**
 * What a run of parent logins made: how many, the Excel sheet of their usernames and passwords (the only time the passwords are known),
 * and what could not be made.
 */
export function ParentLoginsPanel({ run, onDownloaded }: { run: ParentLoginsRun; onDownloaded?: () => void }) {
  const [download, { isLoading }] = useDownloadSheetMutation();
  const { push } = useToast();

  async function save() {
    try {
      await download({ url: "/students/guardians/logins/sheet", body: { logins: run.made }, fallbackName: "parent-logins.xlsx" }).unwrap();
      onDownloaded?.();
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not download the sheet.");
    }
  }

  return (
    <div aria-live="polite" className="space-y-3 text-sm text-foreground">
      {run.busy && (
        <p className="flex items-center gap-2 font-semibold">
          <LoaderCircle className="size-4 animate-spin text-primary" aria-hidden />
          Making parent logins... {run.made.length} made
        </p>
      )}
      {!run.busy && run.done && run.made.length === 0 && !run.error && run.failed.length === 0 && (
        <p>No new login was needed: every one of these parents has one already.</p>
      )}
      {!run.busy && run.made.length > 0 && (
        <div className="space-y-3 rounded-xl border border-warning-line bg-warning-soft px-4 py-3">
          <p className="font-bold">{plural(run.made.length, "parent login")} made</p>
          <p>Download the sheet now: the passwords are not shown again. A lost one gets a new password on the student&apos;s page.</p>
          <Button type="button" onClick={() => void save()} loading={isLoading}>
            {!isLoading && <Download className="size-4" aria-hidden />}
            Download Excel
          </Button>
        </div>
      )}
      {!run.busy && run.done && run.alreadyHad > 0 && run.made.length > 0 && <p className="text-foreground-muted">{plural(run.alreadyHad, "parent")} had a login already.</p>}
      {run.failed.length > 0 && (
        <ul className="space-y-1 text-danger">
          {run.failed.map((f, i) => (
            <li key={i}>
              {f.parent}: {f.reason}
            </li>
          ))}
        </ul>
      )}
      <ModalError message={run.error} />
    </div>
  );
}

/**
 * "Parent logins" from the students list: asks first, makes them, and offers the sheet. Closing with a sheet not downloaded asks once more,
 * since the passwords cannot be shown again.
 */
export function ParentLoginsDialog({ target, onClose }: { target: ParentLoginsTarget; onClose: () => void }) {
  const { run, make } = useParentLogins();
  const [downloaded, setDownloaded] = useState(false);
  const [warned, setWarned] = useState(false);
  const started = run.busy || run.done;
  const unsaved = run.made.length > 0 && !downloaded;
  const close = () => {
    if (unsaved && !warned) setWarned(true);
    else onClose();
  };

  return (
    <AppModal
      title="Parent logins"
      icon={KeyRound}
      busy={run.busy}
      onClose={close}
      footer={
        started ? (
          <HeroButton variant="secondary" onPress={close} isDisabled={run.busy}>
            {warned && unsaved ? "Close without the sheet" : "Close"}
          </HeroButton>
        ) : (
          <>
            <HeroButton variant="secondary" onPress={onClose}>
              Cancel
            </HeroButton>
            <HeroButton variant="primary" onPress={() => void make(target)}>
              Make logins
            </HeroButton>
          </>
        )
      }
    >
      {started ? (
        <ParentLoginsPanel run={run} onDownloaded={() => setDownloaded(true)} />
      ) : (
        <div className="space-y-2 text-sm text-foreground-muted">
          <p>
            {"all" in target
              ? "Every parent who has no login gets one."
              : `The parents of the ${plural(target.studentIds.length, "student")} chosen get a login, if they have none.`}
          </p>
          <p>Each parent gets a username from their name and a password of their own, and sees all their children with it.</p>
        </div>
      )}
      {warned && unsaved && (
        <p role="alert" className="text-sm font-semibold text-danger">
          The passwords are not shown again. Download the sheet first.
        </p>
      )}
    </AppModal>
  );
}
