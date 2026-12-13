import { existsSync, mkdtempSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { PreviewRuntime, PreviewUnavailableError, type PreviewRecipe } from '../../apps/api/src/preview-runtime';

describe('legacy preview process safety', () => {
  it.each([
    { path: 'client/index.html', language: 'html', content: '<!doctype html><title>probe</title>' },
    { path: 'server/app.py', language: 'python', content: 'print("probe")' },
  ])('refuses $path before reading files, spawning or writing a pid marker', async (file) => {
    const root = mkdtempSync(join(tmpdir(), 'maoeh-disabled-preview-'));
    const taskId = 'task-marker';
    const recipe: PreviewRecipe = { taskId, title: 'probe', files: [file], sources: [], skipped: [] };
    const getPreviewRecipe = vi.fn(async () => recipe);
    const runtime = new PreviewRuntime({ getPreviewRecipe }, { workspaceRoot: root, reapIntervalMs: 0 });
    try {
      await expect(runtime.start(taskId)).rejects.toBeInstanceOf(PreviewUnavailableError);
      expect(getPreviewRecipe).not.toHaveBeenCalled();
      expect(existsSync(join(root, '.maoeh', 'preview', taskId, 'preview.pid'))).toBe(false);
    } finally {
      await runtime.dispose();
      rmdirSync(root);
    }
  });
});
