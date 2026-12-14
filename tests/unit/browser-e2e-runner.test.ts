import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { runBrowserE2e } from '../../scripts/run-browser-e2e.mjs';

async function fixture(contents) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'maoeh-browser-runner-'));
  const script = path.join(dir, 'fixture.mjs');
  await writeFile(script, contents, 'utf8');
  return { dir, script };
}

describe('browser e2e execution reports', () => {
  it('persists a passed report and evidence log', async () => {
    const { dir, script } = await fixture("console.log('browser passed');\n");
    const result = await runBrowserE2e({ script, root: dir, reportRoot: path.join(dir, 'reports') });
    expect(result.status).toBe('passed');
    expect(JSON.parse(await readFile(result.reportPath, 'utf8')).status).toBe('passed');
    expect(await readFile(result.logPath, 'utf8')).toContain('status=passed');
  });

  it('classifies failed, timed out, unavailable and exception runs', async () => {
    const failed = await fixture("console.error('assertion failed'); process.exit(2);\n");
    expect((await runBrowserE2e({ script: failed.script, root: failed.dir, reportRoot: path.join(failed.dir, 'reports') })).status).toBe('failed');
    const slow = await fixture("setTimeout(() => {}, 5000);\n");
    const timed = await runBrowserE2e({ script: slow.script, root: slow.dir, reportRoot: path.join(slow.dir, 'reports'), timeoutMs: 50 });
    expect(timed.status).toBe('timed_out');
    const unavailable = await fixture("console.error('Chrome not found — set CHROME_PATH'); process.exit(1);\n");
    expect((await runBrowserE2e({ script: unavailable.script, root: unavailable.dir, reportRoot: path.join(unavailable.dir, 'reports') })).status).toBe('unavailable');
    const exception = await fixture('this is not valid JavaScript\n');
    expect((await runBrowserE2e({ script: exception.script, root: exception.dir, reportRoot: path.join(exception.dir, 'reports') })).status).toBe('exception');
  });

  it('keeps only a known phase and fixed failure metadata in the report and log', async () => {
    const { dir, script } = await fixture(`
      console.log('[1] loading the console');
      console.log(JSON.stringify({ prompt: 'private "instruction"', modelResponse: 'private answer\\nsecond line' }));
      console.error('[fail] Authorization: Bearer secret-fixture-token');
      process.exitCode = 2;
    `);
    const result = await runBrowserE2e({ script, root: dir, reportRoot: path.join(dir, 'reports') });
    expect(result).toMatchObject({ status: 'failed', failedStep: 'load_console' });
    const report = await readFile(result.reportPath, 'utf8');
    const log = await readFile(result.logPath, 'utf8');
    for (const marker of ['instruction', 'private answer', 'second line', 'secret-fixture-token']) {
      expect(report).not.toContain(marker);
      expect(log).not.toContain(marker);
    }
    expect(log).toContain('phase=load_console');
  });
});
