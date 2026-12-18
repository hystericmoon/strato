/**
 * In-memory promise chain. Everything that touches the Chrome bookmark mirror
 * (sync, save, import, bookmark events) runs through one chain per service
 * worker, so operations never interleave.
 */
export function createSerializer() {
  let tail: Promise<unknown> = Promise.resolve();
  return function serialize<T>(fn: () => Promise<T>): Promise<T> {
    const run = tail.then(fn, fn);
    tail = run.catch(() => undefined);
    return run;
  };
}

export const serialize = createSerializer();
