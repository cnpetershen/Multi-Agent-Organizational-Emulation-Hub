import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../../apps/web/src/ErrorBoundary';
import { reactErrorOptions } from '../../apps/web/src/react-error-options';

describe('diagnostic privacy', () => {
  it('keeps raw console sinks out of cognition and API composition', () => {
    for (const file of ['packages/agent-cognition/src/cognition-executor.ts', 'apps/api/src/composition.ts', 'apps/api/src/index.ts', 'apps/web/src/ErrorBoundary.tsx']) {
      expect(readFileSync(file, 'utf8')).not.toMatch(/\bconsole\s*(?:\.|\[)/);
    }
  });

  it('renders the generic boundary without error messages or stacks', () => {
    const boundary = new ErrorBoundary({ children: null });
    const error = new Error('private prompt and model response');
    boundary.state = ErrorBoundary.getDerivedStateFromError(error);
    expect(JSON.stringify(boundary.render())).not.toContain('private prompt and model response');
  });

  it('React error callbacks never print errors or component stacks', () => {
    const sink = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      for (const handler of Object.values(reactErrorOptions)) {
        (handler as (...args: unknown[]) => void)(new Error('private response'), { componentStack: 'private prompt' });
      }
      expect(sink.mock.calls).toEqual(Array.from({ length: 3 }, () => ['[maoeh] web.render_failed']));
    } finally { sink.mockRestore(); }
  });

  it('event diagnostics never print event payloads', () => {
    const dir = mkdtempSync(join(tmpdir(), 'maoeh-log-privacy-'));
    try {
      const file = join(dir, 'events.jsonl');
      writeFileSync(file, JSON.stringify({ type: 'Task.Created', payload: { taskId: 't', title: 'private prompt', goal: 'private response' } }) + '\n');
      for (const script of ['dump-events.mjs', 'diagnose-events.mjs']) {
        const run = spawnSync(process.execPath, [join('scripts', script), file], { encoding: 'utf8' });
        expect(run.status).toBe(0);
        expect(run.stdout).not.toContain('private prompt');
        expect(run.stdout).not.toContain('private response');
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('blocks the legacy host execution probes before they spawn anything', () => {
    for (const script of ['verify-preview.mjs', 'probe-preview-spawn.mjs']) {
      const run = spawnSync(process.execPath, [join('scripts', script)], { encoding: 'utf8', timeout: 5000 });
      expect(run.status).toBe(1);
      expect(run.stderr).toContain('disabled');
    }
  });
});
