import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { spawnLogged } from '../../scripts/lib/logged-process.mjs';
import { startLocalStack, waitForHttp } from '../../scripts/local-stack.mjs';

describe('isolated local stack diagnostics', () => {
  it('rejects a clean checkout without an API build before binding ports', () => {
    const root = mkdtempSync(join(tmpdir(), 'maoeh-missing-build-'));
    try {
      expect(() => startLocalStack({ root, apiPort: 0, webPort: 0 })).toThrow(/API build is missing/u);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('reports an early child exit instead of waiting for the full timeout', async () => {
    const child = spawnLogged(process.execPath, ['-e', 'process.exit(7)'], { cwd: process.cwd(), env: process.env }, null);
    const started = Date.now();
    await expect(waitForHttp('http://127.0.0.1:9', {
      label: 'missing test server', timeoutMs: 10_000, processEntry: child,
    })).rejects.toThrow(/exited early with code 7/u);
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});
