import { createServer } from 'node:net';
import { describe, expect, it } from 'vitest';
import { bindFreePort, pickFreePort, probePort } from '../../scripts/ports.mjs';

describe('local port selection', () => {
  it('reports an occupied listener and skips it when choosing the preferred port', async () => {
    const server = createServer();
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    try {
      const address = server.address();
      if (address === null || typeof address === 'string') throw new Error('missing listener port');
      expect(await probePort(address.port)).toBe('occupied');
      const chosen = await pickFreePort({ preferred: address.port });
      expect(chosen).not.toBe(address.port);
      expect(await probePort(chosen)).toBe('available');
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it('returns an explicitly bindable port and prefers a free preferred port', async () => {
    const first = await bindFreePort();
    expect(first).toBeGreaterThan(0);
    expect(await probePort(first)).toBe('available');
    expect(await pickFreePort({ preferred: first })).toBe(first);
  });

  it('rejects an invalid port instead of binding the wrong interface', async () => {
    expect(await probePort(0)).toBe('available');
    expect(await probePort(-1)).toBe('unknown');
    expect(await probePort(70000)).toBe('unknown');
  });
});
