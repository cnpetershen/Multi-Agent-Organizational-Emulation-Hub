import { createServer } from 'node:http';
import { describe, expect, it } from 'vitest';
import { assertPortAvailable } from '../e2e/ports.mjs';

describe('browser regression port protection', () => {
  it('leaves an existing listener available when the preflight rejects its port', async () => {
    const server = createServer((_request, response) => response.end('existing service'));
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    try {
      const address = server.address();
      if (address === null || typeof address === 'string') throw new Error('Expected a TCP listener');
      await expect(assertPortAvailable(address.port)).rejects.toThrow('EADDRINUSE');
      const response = await fetch(`http://127.0.0.1:${address.port}`);
      expect(await response.text()).toBe('existing service');
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
});
