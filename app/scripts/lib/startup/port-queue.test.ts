import { createPortQueue } from './port-queue';

function createPort() {
  const listeners = new Set<() => void>();
  return {
    onDisconnect: {
      addListener: jest.fn((listener: () => void) => listeners.add(listener)),
      removeListener: jest.fn((listener: () => void) =>
        listeners.delete(listener),
      ),
    },
    disconnect() {
      for (const listener of listeners) {
        listener();
      }
      listeners.clear();
    },
  };
}

describe('createPortQueue', () => {
  it('drops closed ports across both startup phases', () => {
    const reportError = jest.fn();
    const worker = createPortQueue<void>(reportError);
    const controller = createPortQueue<void>(reportError);
    const closedDuringImport = createPort();
    const closedDuringInit = createPort();
    const livePort = createPort();
    const attach = jest.fn();
    for (const port of [closedDuringImport, closedDuringInit, livePort]) {
      worker.enqueue(port, () => controller.enqueue(port, () => attach(port)));
    }

    closedDuringImport.disconnect();
    worker.open();
    closedDuringInit.disconnect();
    controller.open();

    expect(closedDuringImport.onDisconnect.addListener).toHaveBeenCalledTimes(
      1,
    );
    expect(attach).toHaveBeenCalledTimes(1);
    expect(attach).toHaveBeenCalledWith(livePort);
    expect(livePort.onDisconnect.removeListener).toHaveBeenCalledTimes(2);
    expect(reportError).not.toHaveBeenCalled();
  });

  it('continues draining when a port is invalidated during handoff', () => {
    const reportError = jest.fn();
    const queue = createPortQueue<void>(reportError);
    const attach = jest.fn();
    queue.enqueue(createPort(), () => {
      throw new Error(
        "Failed to read the 'onMessage' property from 'Object': Extension context invalidated.",
      );
    });
    queue.enqueue(createPort(), attach);

    queue.open();

    expect(attach).toHaveBeenCalledTimes(1);
    expect(reportError).not.toHaveBeenCalled();
  });

  it('discards a port already invalidated when it arrives', () => {
    const reportError = jest.fn();
    const queue = createPortQueue<void>(reportError);
    const attach = jest.fn();
    const port = {
      get onDisconnect(): never {
        throw new Error('Extension context invalidated.');
      },
    };

    expect(queue.enqueue(port, attach)).toBe(false);
    queue.open();

    expect(attach).not.toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
  });

  it('reports unexpected setup errors', () => {
    const reportError = jest.fn();
    const queue = createPortQueue<void>(reportError);
    const error = new Error('Failed to set up provider');
    queue.open();

    queue.enqueue(createPort(), () => {
      throw error;
    });

    expect(reportError).toHaveBeenCalledWith(error);
  });

  it('waits for a new initialization after repair starts', () => {
    const queue = createPortQueue<{ error: Error } | undefined>(jest.fn());
    const attach = jest.fn();
    queue.open({ error: new Error('Initialization failed') });
    queue.reset();

    queue.enqueue(createPort(), attach);

    expect(attach).not.toHaveBeenCalled();
    queue.open(undefined);
    expect(attach).toHaveBeenCalledWith(undefined);
  });
});
