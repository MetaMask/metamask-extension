import type { Runtime } from 'webextension-polyfill';
import type { EnvironmentType } from '../../../../shared/constants/app';

/**
 * Distinguishes browser port closure from setup errors.
 *
 * @param error - An error thrown by a port operation.
 * @returns Whether the browser reported a disconnected port.
 */
export function isPortDisconnectedError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /(?:Extension context invalidated\.|Attempting to use a disconnected port object\.?|Attempt to postMessage on disconnected port\.?)$/u.test(
      error.message,
    )
  );
}

type StartupFailure = { error: unknown };
type Attach = (failure?: StartupFailure) => void;

export type PortSession = {
  readonly port: Runtime.Port;
  readonly external: boolean;
  attach?: Attach;
  recovery?: () => void;
  ui?: { environment: EnvironmentType; tabId?: number };
  onClose?: () => void;
  run: (callback: () => void) => void;
  close: () => void;
  stopRecovery: () => void;
};

/**
 * Keeps one record per native port from browser intake through disconnect.
 *
 * @param reportError - Reports unexpected port errors.
 * @returns The session registry and its startup hooks.
 */
export function createPortSessions(reportError: (error: unknown) => void) {
  const sessions = new Set<PortSession>();
  let prepare: ((session: PortSession) => void) | undefined;
  let initialization: Promise<void> | undefined;
  let ready: { failure?: StartupFailure } | undefined;

  function report(error: unknown) {
    if (!isPortDisconnectedError(error)) {
      reportError(error);
    }
  }

  function cleanup(callback?: () => void) {
    try {
      callback?.();
    } catch (error) {
      report(error);
    }
  }

  function attachIfReady(session: PortSession) {
    if (ready && session.attach) {
      const { attach } = session;
      delete session.attach;
      const { failure } = ready;
      session.run(() => attach(failure));
    }
  }

  return {
    sessions: sessions as ReadonlySet<PortSession>,
    accept(port: Runtime.Port, external = false, onAccept?: () => void) {
      try {
        const { onDisconnect } = port;
        const session: PortSession = {
          port,
          external,
          run(callback) {
            if (sessions.has(session)) {
              try {
                callback();
              } catch (error) {
                session.close();
                report(error);
              }
            }
          },
          close() {
            if (sessions.delete(session)) {
              delete session.attach;
              cleanup(() => onDisconnect.removeListener(session.close));
              session.stopRecovery();
              cleanup(session.onClose);
            }
          },
          stopRecovery() {
            const { recovery } = session;
            delete session.recovery;
            cleanup(recovery);
          },
        };
        onDisconnect.addListener(session.close);
        sessions.add(session);
        session.run(() => {
          onAccept?.();
          prepare?.(session);
        });
        return session;
      } catch (error) {
        report(error);
        return undefined;
      }
    },
    start(prepareSession: (session: PortSession) => void) {
      prepare = prepareSession;
      for (const session of sessions) {
        session.run(() => prepareSession(session));
      }
    },
    whenReady(session: PortSession, attach: Attach) {
      session.attach = attach;
      attachIfReady(session);
    },
    waitFor(promise: Promise<void>) {
      initialization = promise;
      ready = undefined;
      const settle = (failure?: StartupFailure) => {
        if (initialization === promise) {
          ready = { failure };
          sessions.forEach(attachIfReady);
        }
      };
      promise.then(
        () => settle(),
        (error) => settle({ error }),
      );
    },
  };
}

export type PortSessions = ReturnType<typeof createPortSessions>;
