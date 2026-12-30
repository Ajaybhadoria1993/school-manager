/**
 * Work that waits for one another: what has the same key (a school) runs one after the other, in the order it came, whether the one before
 * worked or failed. For a change that reads what is stored, checks it and then writes, where two at the same moment would each be checked
 * before the other is written. The queue lives in this process: the API runs as one process (deploy/Dockerfile.api).
 */
export function makeQueue(): <T>(key: string, work: () => Promise<T>) => Promise<T> {
  const tails = new Map<string, Promise<void>>();
  return async (key, work) => {
    const before = tails.get(key) ?? Promise.resolve();
    let done!: () => void;
    const mine = new Promise<void>((resolve) => (done = resolve));
    const tail = before.then(() => mine);
    tails.set(key, tail);
    await before;
    try {
      return await work();
    } finally {
      done();
      if (tails.get(key) === tail) tails.delete(key);
    }
  };
}
