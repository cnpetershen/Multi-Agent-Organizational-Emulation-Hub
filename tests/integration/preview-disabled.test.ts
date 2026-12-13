import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { ControlQuery } from '@maoeh/organization-control';
import { createPreviewApi } from '../../apps/api/src/composition';
import { handleApiRequest, type ApiRuntime } from '../../apps/api/src/api-adapter';
import { PreviewUnavailableError, UnknownPreviewTaskError } from '../../apps/api/src/preview-runtime';

describe('delivered program execution is disabled', () => {
  it('describes task files without starting a process or touching existing preview directories', async () => {
    const workspace = mkdtempSync(join(tmpdir(), 'maoeh-preview-disabled-'));
    const root = join(workspace, '.maoeh');
    const previews = join(root, 'preview');
    const oldPreview = join(previews, 'existing');
    mkdirSync(oldPreview, { recursive: true });
    const sentinel = join(oldPreview, 'sentinel.txt');
    writeFileSync(sentinel, 'do not remove');
    const task = { taskId: 'task-1', title: 'Delivery', goal: 'A page', workflowInstanceId: null,
      result: { data: { 'index.html': '<!doctype html><title>delivery</title>' } } };
    const query = { getTask: (id: string) => id === task.taskId ? task : null } as unknown as ControlQuery;
    const api = createPreviewApi(query, workspace);
    try {
      const status = await api.status(task.taskId);
      expect(status).toMatchObject({ available: false, state: 'stopped', previewUrl: null, plan: 'none' });
      expect(status.error).toContain('disabled');
      await expect(api.start(task.taskId)).rejects.toBeInstanceOf(PreviewUnavailableError);
      await expect(api.status('missing')).rejects.toBeInstanceOf(UnknownPreviewTaskError);
      await expect(api.stop(task.taskId)).resolves.toMatchObject({ available: false, state: 'stopped' });
      expect(existsSync(sentinel)).toBe(true);
      expect(readFileSync(sentinel, 'utf8')).toBe('do not remove');
    } finally {
      await api.dispose();
      if (existsSync(sentinel)) unlinkSync(sentinel);
      for (const directory of [oldPreview, previews, root, workspace]) if (existsSync(directory)) rmdirSync(directory);
    }
  });

  it('rejects HTTP start even if an injected preview service offers to run it', async () => {
    const start = vi.fn(async () => { throw new Error('must never be invoked'); });
    const api = { preview: { start, status: vi.fn(), stop: vi.fn() } } as unknown as ApiRuntime;
    const response = await handleApiRequest(new Request('http://localhost/api/preview/task-1/start', { method: 'POST' }), api);
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: 'preview_execution_disabled' });
    expect(start).not.toHaveBeenCalled();
  });
});
