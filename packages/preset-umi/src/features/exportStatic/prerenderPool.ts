import { createRequire } from 'module';
import { join } from 'path';
import { Worker } from 'worker_threads';

type Route = { index: number; path: string };
type Result =
  | { type: 'html'; html: string; state: unknown }
  | { type: 'render-error' | 'fatal'; error: Error };
type WorkerMessage = { type: 'ready' } | (Result & { index: number });

export interface PrerenderWorkerOptions {
  count: number;
  stateModule?: string;
}

export function createPrerenderPool(
  cwd: string,
  entry: string,
  paths: string[],
  options: PrerenderWorkerOptions,
) {
  const count = Math.min(paths.length, options.count);
  const projectRequire = createRequire(join(cwd, 'package.json'));
  const stateModule =
    options.stateModule && projectRequire.resolve(options.stateModule);
  const adapter = stateModule && projectRequire(stateModule);
  if (
    stateModule &&
    (typeof adapter.capture !== 'function' ||
      typeof adapter.restore !== 'function')
  ) {
    throw new Error(
      'exportStatic.prerenderWorkers.stateModule must export capture and restore functions',
    );
  }
  const slots: { worker: Worker; ready: boolean; current?: number }[] = [];
  const jobs = new Map<
    number,
    { promise: Promise<Result>; finish: (result: Result) => void }
  >();
  let dispatched = 0;
  let consumed = 0;
  let failure: Error | undefined;
  let shutdown: Promise<void> | undefined;

  function job(index: number) {
    const existing = jobs.get(index);
    if (existing) return existing;
    let finish!: (result: Result) => void;
    const promise = new Promise<Result>((resolve) => {
      finish = resolve;
    });
    const pending = { promise, finish };
    jobs.set(index, pending);
    return pending;
  }

  function close(reason = new Error('Prerender pool closed')) {
    if (!shutdown) {
      failure = reason;
      for (const pending of jobs.values())
        pending.finish({ type: 'fatal', error: reason });
      jobs.clear();
      shutdown = Promise.all(
        slots.map(({ worker }) => worker.terminate()),
      ).then(() => undefined);
    }
    return shutdown;
  }

  function throwIfFailed() {
    if (failure) throw failure;
  }

  function dispatch() {
    if (failure) return;
    for (const slot of slots) {
      // Bound the completed HTML buffered behind a slow earlier route.
      if (dispatched >= paths.length || dispatched >= consumed + count * 2)
        break;
      if (!slot.ready || slot.current !== undefined) continue;
      const index = dispatched++;
      slot.current = index;
      job(index);
      slot.worker.postMessage({ index, path: paths[index] } satisfies Route);
    }
  }

  try {
    for (let i = 0; i < count; i++) {
      const worker = new Worker(
        require.resolve('../../../assets/prerenderWorker.cjs'),
        { workerData: { entry, stateModule } },
      );
      const slot: (typeof slots)[number] = { worker, ready: false };
      slots.push(slot);
      worker.on('error', (error) => {
        void close(error);
      });
      worker.on('exit', (code) => {
        if (!failure)
          void close(
            new Error(`Prerender worker exited unexpectedly (code ${code})`),
          );
      });
      worker.on('message', (message: WorkerMessage) => {
        if (failure) return;
        if (message.type === 'ready') {
          slot.ready = true;
        } else if (message.type === 'fatal') {
          void close(message.error);
          return;
        } else {
          job(message.index).finish(message);
          slot.current = undefined;
        }
        dispatch();
      });
    }
  } catch (error) {
    void close(error as Error);
    throw error;
  }

  return {
    close,
    throwIfFailed,
    async next(path: string) {
      const index = consumed;
      throwIfFailed();
      if (path !== paths[index])
        throw new Error(`Unexpected prerender route: ${path}`);
      const result = await job(index).promise;
      jobs.delete(index);
      consumed++;
      if (result.type === 'fatal') throw result.error;
      dispatch();
      if (result.type === 'html')
        await adapter?.restore(result.state, { index, path });
      throwIfFailed();
      return result;
    },
  };
}

export type PrerenderPool = ReturnType<typeof createPrerenderPool>;
