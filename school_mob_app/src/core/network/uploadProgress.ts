/**
 * How far the running upload is, for the loader that shows it (shared/ui/UploadProgress.tsx), as on the website.
 * 1 to 99 while the file is being sent and saved; 100 only when the server has said yes.
 */
import type { AxiosProgressEvent } from 'axios';
import { create } from 'zustand';

export interface UploadState {
  percent: number;
  stage: 'sending' | 'saving' | 'done';
}

const DONE_SHOWN_MS = 900;

export const useUpload = create<{ upload: UploadState | null }>(() => ({
  upload: null,
}));

export const hideUpload = () => useUpload.setState({ upload: null });

let hideTimer: ReturnType<typeof setTimeout> | undefined;

function show({ loaded, total }: AxiosProgressEvent): void {
  if (!total) {
    return;
  }
  const percent = Math.min(99, Math.max(1, Math.round((loaded * 100) / total)));
  useUpload.setState({
    upload: { percent, stage: loaded >= total ? 'saving' : 'sending' },
  });
}

/** Runs a request that carries files; give `onUploadProgress` to axios. */
export async function withProgress<T>(
  send: (onUploadProgress: (event: AxiosProgressEvent) => void) => Promise<T>,
): Promise<T> {
  clearTimeout(hideTimer);
  useUpload.setState({ upload: { percent: 1, stage: 'sending' } });
  try {
    const answer = await send(show);
    useUpload.setState({ upload: { percent: 100, stage: 'done' } });
    hideTimer = setTimeout(hideUpload, DONE_SHOWN_MS);
    return answer;
  } catch (e) {
    // What went wrong is said by the screen that sent it.
    hideUpload();
    throw e;
  }
}
