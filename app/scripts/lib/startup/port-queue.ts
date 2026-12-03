import type { Runtime } from 'webextension-polyfill';

type DisconnectEvent = {
  addListener: (listener: () => void) => void;
  removeListener: (listener: () => void) => void;
};

export type StartupPortHandler = (
  port: Runtime.Port,
  external?: boolean,
) => void;

/** A native port may be retired before its disconnect event reaches JS. */
export function isPortDisconnectedError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /(?:Extension context invalidated\.|Attempting to use a disconnected port object\.?|Attempt to postMessage on disconnected port\.?)$/u.test(
      error.message,
    )
  );
}

/**
 * Holds connections until a startup phase is ready. A disconnect deletes the
 * queued callback immediately, even if startup never settles.
 *
 * @param reportError - Reports unexpected setup failures.
 * @returns A queue that can be opened again after background repair.
 */
export function createPortQueue<Value>(reportError: (error: unknown) => void) {
  const pending = new Map<() => void, (value: Value) => void>();
  let ready: { value: Value } | undefined;

  function run(callback: () => void): boolean {
    try {
      callback();
      return true;
    } catch (error) {
      if (!isPortDisconnectedError(error)) {
        reportError(error);
      }
      return false;
    }
  }

  return {
    enqueue(
      port: { onDisconnect: DisconnectEvent },
      connect: (value: Value) => void,
    ) {
      return run(() => {
        if (ready) {
          connect(ready.value);
          return;
        }

        const { onDisconnect } = port;
        const cancel = () => {
          pending.delete(cancel);
        };
        const resume = (value: Value) => {
          cancel();
          run(() => {
            onDisconnect.removeListener(cancel);
            connect(value);
          });
        };
        onDisconnect.addListener(cancel);
        pending.set(cancel, resume);
      });
    },
    open(value: Value) {
      ready = { value };
      for (const connect of pending.values()) {
        connect(value);
      }
    },
    reset() {
      ready = undefined;
    },
  };
}

export type StartupPortQueue = ReturnType<
  typeof createPortQueue<StartupPortHandler>
>;
