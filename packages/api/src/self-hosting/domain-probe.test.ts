import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';

const network = vi.hoisted(() => ({ https: vi.fn(), tls: vi.fn() }));
vi.mock('node:https', () => ({ request: network.https }));
vi.mock('node:tls', () => ({ connect: network.tls }));
import { nodeProbe } from './domain-check.js';

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('bounded production domain probes', () => {
  it('supplies an absolute HTTPS deadline and reports deadline aborts as timeout', async () => {
    const req = Object.assign(new EventEmitter(), {
      end: vi.fn(),
      destroy: vi.fn(),
    });
    let signal: AbortSignal | undefined;
    network.https.mockImplementation((options) => {
      signal = options.signal;
      return req;
    });
    const deadline = vi.spyOn(AbortSignal, 'timeout');
    const result = nodeProbe.instance('club.test', '127.0.0.1');
    expect(deadline).toHaveBeenCalledWith(8000);
    expect(signal).toBeInstanceOf(AbortSignal);
    // Node's https request translates an aborted signal into this error.
    req.emit(
      'error',
      Object.assign(new Error('aborted'), { code: 'ABORT_ERR' }),
    );
    expect(await result).toEqual({ kind: 'unreachable', reason: 'timeout' });
    deadline.mockRestore();
  });
  it('destroys an oversized response instead of continuing to read it', async () => {
    const req = Object.assign(new EventEmitter(), {
      end: vi.fn(),
      destroy: vi.fn(),
    });
    const response = Object.assign(new EventEmitter(), {
      setEncoding: vi.fn(),
      destroy: vi.fn(),
    });
    let receive: (response: unknown) => void = () => {};
    network.https.mockImplementation((_options, callback) => {
      receive = callback;
      return req;
    });
    const result = nodeProbe.instance('club.test', '127.0.0.1');
    receive(response);
    response.emit('data', 'ä'.repeat(1025));
    expect(await result).toEqual({
      kind: 'unreachable',
      reason: 'response_too_large',
    });
    expect(response.destroy).toHaveBeenCalledOnce();
    expect(req.destroy).toHaveBeenCalledOnce();
  });
  it('bounds TLS handshake time even without an inactivity timeout event', async () => {
    vi.useFakeTimers();
    const socket = Object.assign(new EventEmitter(), {
      destroy: vi.fn(() => {
        socket.emit('close');
      }),
    });
    network.tls.mockReturnValue(socket);
    const result = nodeProbe.certificate('club.test', '127.0.0.1');
    await vi.advanceTimersByTimeAsync(8000);
    expect(await result).toEqual({ error: 'timeout' });
    expect(socket.destroy).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
