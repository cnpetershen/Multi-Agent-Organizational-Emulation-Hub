import { mkdtempSync, rmdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startApiServer } from '../../apps/api/src/composition';
import { pickFreePort } from '../../scripts/ports.mjs';

const webRequire = createRequire(new URL('../../apps/web/package.json', import.meta.url));

function connects(host: string, port: number): Promise<boolean> {
  return new Promise((done) => {
    const socket = createConnection({ host, port });
    socket.setTimeout(1_500);
    socket.once('connect', () => { socket.destroy(); done(true); });
    socket.once('error', () => { socket.destroy(); done(false); });
    socket.once('timeout', () => { socket.destroy(); done(false); });
  });
}

afterEach(() => vi.unstubAllEnvs());

describe('local development listeners', () => {
  it('binds API and web to IPv4 loopback and keeps their proxy working', async () => {
    vi.stubEnv('MAOEH_LLM_MODE', 'mock');
    const stateDir = mkdtempSync(join(tmpdir(), 'maoeh-loopback-'));
    const api = await startApiServer(0, {
      eventLogPath: null, planningDir: join(stateDir, 'planning'), sandboxStateDir: join(stateDir, 'sandbox'),
      tick: { activeIntervalMs: 60_000, idleIntervalMs: 60_000, pausedIntervalMs: 60_000 },
    });
    try {
      vi.stubEnv('PORT', String(api.port));
      // Vite treats port 0 as "unset" and falls back to 5173 even with strictPort. Pick a real
      // free port first so an unrelated local Vite server can never break or join this test.
      const webPort = await pickFreePort();
      const vite = await import(pathToFileURL(webRequire.resolve('vite')).href);
      const web = await vite.createServer({
        root: resolve('apps/web'), configFile: resolve('apps/web/vite.config.ts'),
        server: { port: webPort, strictPort: true }, logLevel: 'silent', clearScreen: false,
      });
      try {
        await web.listen();
        const address = web.httpServer?.address();
        expect(address).not.toBeNull();
        if (typeof address !== 'object' || address === null) throw new Error('web did not bind TCP');
        expect(api.host).toBe('127.0.0.1');
        expect(address.address).toBe('127.0.0.1');
        expect(web.config.preview.host).toBe('127.0.0.1');
        const response = await fetch(`http://127.0.0.1:${address.port}/api/llm`);
        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({ mode: 'mock' });
        expect(await connects('127.0.0.2', api.port)).toBe(false);
        expect(await connects('127.0.0.2', address.port)).toBe(false);
      } finally {
        await web.close();
      }
    } finally {
      await api.close();
      rmdirSync(stateDir);
    }
  }, 60_000);
});
