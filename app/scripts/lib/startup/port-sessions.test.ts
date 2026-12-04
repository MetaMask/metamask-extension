import type { Runtime } from 'webextension-polyfill';
import { withResolvers } from '../../../../shared/lib/promise-with-resolvers';
import { createPortSessions } from './port-sessions';

function createMockPort() {
  const listeners = new Set<() => void>();
  const port = {
    onDisconnect: {
      addListener: jest.fn((listener: () => void) => listeners.add(listener)),
      removeListener: jest.fn((listener: () => void) =>
        listeners.delete(listener),
      ),
    },
  } as unknown as Runtime.Port;
  return {
    port,
    disconnect() {
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

describe('createPortSessions', () => {
  it('attaches only live ports after the background is ready', async () => {
    const registry = createPortSessions(jest.fn());
    const initialization = withResolvers<void>();
    const closedBeforeBackground = createMockPort();
    const closedBeforeReady = createMockPort();
    const internal = createMockPort();
    const external = createMockPort();
    const prepare = jest.fn();
    const attach = jest.fn();
    registry.waitFor(initialization.promise);

    registry.accept(closedBeforeBackground.port);
    closedBeforeBackground.disconnect();
    registry.accept(closedBeforeReady.port, true);
    registry.accept(internal.port);
    registry.accept(external.port, true);
    registry.start((session) => {
      prepare(session.port);
      registry.whenReady(session, () => attach(session.port, session.external));
    });
    closedBeforeReady.disconnect();

    expect(registry.sessions.size).toBe(2);
    expect(prepare).not.toHaveBeenCalledWith(closedBeforeBackground.port);
    expect(attach).not.toHaveBeenCalled();
    initialization.resolve();
    await initialization.promise;

    expect(attach).toHaveBeenCalledTimes(2);
    expect(attach).toHaveBeenCalledWith(internal.port, false);
    expect(attach).toHaveBeenCalledWith(external.port, true);
  });

  it('runs recovery and presence cleanup once when two close signals arrive', () => {
    const registry = createPortSessions(jest.fn());
    const { port, disconnect } = createMockPort();
    const recovery = jest.fn();
    const close = jest.fn();
    const session = registry.accept(port);
    if (!session) {
      throw new Error('Expected a live session');
    }
    session.recovery = recovery;
    session.onClose = close;

    disconnect();
    session.close();

    expect(registry.sessions.size).toBe(0);
    expect(recovery).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('continues attaching ports when one port is invalidated', async () => {
    const reportError = jest.fn();
    const registry = createPortSessions(reportError);
    const initialization = withResolvers<void>();
    const attach = jest.fn();
    registry.waitFor(initialization.promise);
    const deadPort = createMockPort().port;
    registry.start((session) => {
      registry.whenReady(session, () => {
        if (session.port === deadPort) {
          throw new Error(
            "Failed to read the 'onMessage' property from 'Object': Extension context invalidated.",
          );
        }
        attach(session.port);
      });
    });
    registry.accept(deadPort);
    const livePort = createMockPort().port;
    registry.accept(livePort);

    initialization.resolve();
    await initialization.promise;

    expect(registry.sessions.size).toBe(1);
    expect(attach).toHaveBeenCalledWith(livePort);
    expect(reportError).not.toHaveBeenCalled();
  });

  it('reports unexpected setup errors and removes the failed session', () => {
    const reportError = jest.fn();
    const registry = createPortSessions(reportError);
    const error = new Error('Failed to set up provider');
    registry.start(() => {
      throw error;
    });

    registry.accept(createMockPort().port);

    expect(registry.sessions.size).toBe(0);
    expect(reportError).toHaveBeenCalledWith(error);
  });

  it('ignores an old initializer when a repair starts a new one', async () => {
    const registry = createPortSessions(jest.fn());
    const failed = withResolvers<void>();
    const repair = withResolvers<void>();
    const attach = jest.fn();
    registry.waitFor(failed.promise);
    registry.start((session) => registry.whenReady(session, attach));
    registry.accept(createMockPort().port);
    registry.waitFor(repair.promise);

    failed.reject(new Error('Previous initialization failed'));
    await expect(failed.promise).rejects.toThrow(
      'Previous initialization failed',
    );
    expect(attach).not.toHaveBeenCalled();
    repair.resolve();
    await repair.promise;

    expect(attach).toHaveBeenCalledTimes(1);
    expect(attach).toHaveBeenCalledWith(undefined);
  });
});
