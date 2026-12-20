import { useUpload, withProgress } from '@/core/network/uploadProgress';

const now = () => useUpload.getState().upload;

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("an upload's progress", () => {
  it('goes from 1 to 99 while sending and saving, and is 100 when the server says yes', async () => {
    await withProgress(async onUploadProgress => {
      expect(now()).toEqual({ percent: 1, stage: 'sending' });
      onUploadProgress({ loaded: 40, total: 100 } as never);
      expect(now()).toEqual({ percent: 40, stage: 'sending' });
      onUploadProgress({ loaded: 100, total: 100 } as never);
      expect(now()).toEqual({ percent: 99, stage: 'saving' });
    });
    expect(now()).toEqual({ percent: 100, stage: 'done' });
    jest.advanceTimersByTime(1000);
    expect(now()).toBeNull();
  });

  it('goes away at once when the upload fails', async () => {
    await expect(
      withProgress(() => Promise.reject(new Error('no'))),
    ).rejects.toThrow('no');
    expect(now()).toBeNull();
  });
});
