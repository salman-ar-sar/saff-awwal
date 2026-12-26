/**
 * Runs one job at a time. A request made during a run waits for it; a newer request replaces the one waiting. Everyone
 * who asked gets the result of the run that covered their request. A running job can ask `superseded()` and stop early.
 */
export function latestWins<A, R>(run: (arg: A, superseded: () => boolean) => Promise<R>): (arg: A) => Promise<R> {
  interface Waiting { arg: A; promise: Promise<R>; resolve: (r: R) => void; reject: (e: unknown) => void }
  let waiting: Waiting | null = null;
  let running = false;

  async function drain() {
    running = true;
    while (waiting) {
      const job: Waiting = waiting;
      waiting = null;
      try {
        job.resolve(await run(job.arg, () => waiting !== null));
      } catch (error) {
        job.reject(error);
      }
    }
    running = false;
  }

  return (arg) => {
    if (waiting) {
      waiting.arg = arg;
      return waiting.promise;
    }
    let resolve!: (r: R) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<R>((yes, no) => { resolve = yes; reject = no; });
    waiting = { arg, promise, resolve, reject };
    if (!running) void drain();
    return promise;
  };
}
