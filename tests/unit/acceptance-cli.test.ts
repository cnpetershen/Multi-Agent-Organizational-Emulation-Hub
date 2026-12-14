import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const script = join(process.cwd(), 'scripts', 'acceptance.mjs');

describe('one-click acceptance command', () => {
  it('writes a real preflight report without disclosing the API key', () => {
    const out = mkdtempSync(join(tmpdir(), 'maoeh-acceptance-'));
    try {
      const run = spawnSync(process.execPath, [script, '--preflight', '--json'], {
        cwd: process.cwd(),
        encoding: 'utf8',
        env: {
          ...process.env,
          MAOEH_ACCEPTANCE_OUT: out,
          MAOEH_LLM_MODE: 'live',
          MAOEH_LLM_API_KEY: 'acceptance-secret-must-not-leak',
        },
      });
      expect(run.status, run.stderr).toBe(0);
      expect(run.stdout).not.toContain('acceptance-secret-must-not-leak');
      const report = JSON.parse(run.stdout) as {
        status: string;
        modelPolicy: { mode: string; liveCalls: string };
        steps: { id: string; status: string; logPath: string }[];
      };
      expect(report.status).toBe('passed');
      expect(report.modelPolicy).toEqual({ mode: 'mock', liveCalls: 'not_run', apiKeyPassedToChildren: false });
      expect(report.steps[0]).toMatchObject({ id: 'preflight', status: 'passed' });
      const runDirs = readdirSync(out);
      expect(runDirs).toHaveLength(1);
      const written = readFileSync(join(out, runDirs[0]!, 'report.json'), 'utf8');
      expect(written).toContain('"id": "preflight"');
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });

  it('rejects an unknown option with a diagnosable error', () => {
    const run = spawnSync(process.execPath, [script, '--bogus'], {
      cwd: process.cwd(), encoding: 'utf8', env: process.env,
    });
    expect(run.status).toBe(2);
    expect(run.stderr).toContain('Unknown option: --bogus');
  });

  it('documents the isolated start command and the mock-only boundary', () => {
    const run = spawnSync(process.execPath, [script, '--help'], {
      cwd: process.cwd(), encoding: 'utf8', env: process.env,
    });
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('MAOEH_LLM_MODE=mock');
    expect(run.stdout).toContain('does not verify the disabled G1.3 executor');
  });

  it('documents the isolated start command and its port-conflict behavior', () => {
    const startScript = join(process.cwd(), 'scripts', 'start-isolated.mjs');
    const run = spawnSync(process.execPath, [startScript, '--help'], {
      cwd: process.cwd(), encoding: 'utf8', env: process.env,
    });
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('Existing services on 3001/5173 are left untouched');
    expect(run.stdout).toContain('--check');
  });
});
