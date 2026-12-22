import { isObject } from '@metamask/type-utils';
// @ts-expect-error pipeline() isn't defined as part of @types/readable-stream
import { pipeline, Duplex } from 'readable-stream';

class Substream extends Duplex {
  parent: Duplex;

  name: string;

  constructor(parent: Duplex, name: string) {
    super({ objectMode: true });
    this.parent = parent;
    this.name = name;
  }

  _read() {
    return undefined;
  }

  _write(
    value: unknown,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ) {
    if (isObject(value) && value.name === this.name) {
      this.parent.push({
        type: 'caip-348',
        data: value.data,
      });
    }
    callback();
  }
}

export class CaipStream extends Duplex {
  substream: Duplex;

  name: string;

  constructor(name: string) {
    super({ objectMode: true });
    this.name = name;
    this.substream = new Substream(this, name);
  }

  _read() {
    return undefined;
  }

  _write(
    value: unknown,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ) {
    if (isObject(value) && value.type === 'caip-348') {
      this.substream.push({ name: this.name, data: value.data });
    }
    callback();
  }
}

/**
 * Creates a pipeline using a port stream meant to be consumed by the JSON-RPC engine:
 * - accepts only incoming CAIP messages intended for evm providers from the port stream
 * - unwraps these incoming messages into `{ name, data }` frames on a new stream that a multiplexer can operate off
 * - wraps the outgoing frames for `name` from the new stream back into the CAIP message format, and drops other frames
 * - writes these messages back to the port stream
 *
 * @param portStream - The source and sink duplex stream
 * @param name - The name of the multiplexed substream the CAIP messages are exposed as
 * @returns a new duplex stream that should be operated on instead of the original portStream
 */
export const createCaipStream = (portStream: Duplex, name: string): Duplex => {
  const caipStream = new CaipStream(name);

  /** Cleanly end the CAIP side if the port goes away. */
  const handlePortGone = () => {
    // End only once
    if (
      !caipStream.substream.destroyed &&
      !caipStream.substream.writableEnded
    ) {
      caipStream.substream.end();
    }
  };

  // 1. Listen for tab/iframe shutdown signals
  // A DuplexStream streams emits 'close' and/or 'end' event. If it is an ExtensionPortStream,
  // it automatically calls `destroy` on the stream when the chrome.runtime.Port disconnects.
  portStream.once?.('close', handlePortGone);
  portStream.once?.('end', handlePortGone);

  // 2. Wire up the full duplex pipeline
  pipeline(portStream, caipStream, portStream, (err: Error | null) => {
    caipStream.substream.destroy();

    if (err && err.message !== 'Premature close') {
      console.error('MetaMask CAIP stream error:', err);
    }
  });

  return caipStream.substream;
};
