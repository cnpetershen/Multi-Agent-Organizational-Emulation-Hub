import { describe, expect, it } from 'vitest';
import type { ControlCommand } from '@maoeh/organization-control';
import { startApiServer } from '../../apps/api/src/composition';

/** A real workflow may deliver files; HTTP preview must refuse to execute them. */

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

type Json = Readonly<Record<string, unknown>>;

async function waitFor<T>(read: () => Promise<T | null>, label: string, timeoutMs = 60_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value !== null) return value;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`);
    await sleep(100);
  }
}

function viewOf(value: unknown): Json {
  return (typeof value === 'object' && value !== null ? value : {}) as Json;
}

const MANDATE = '开发一个俄罗斯方块程序\n前端Web SPA 后端用python，后端用来记录每次排名和得分';

describe('preview runtime over HTTP', () => {
  it('refuses to execute a finished workflow delivery and preserves its artifacts', async () => {
    const server = await startApiServer(0, { requirePlanConfirmation: false, 
      tick: { activeIntervalMs: 5, idleIntervalMs: 25 },
      eventLogPath: null,
    });
    const base = `http://127.0.0.1:${String(server.port)}/api`;
    const get = async (path: string): Promise<Response> =>
      fetch(`${base}${path}`, { headers: { connection: 'close' } });
    const post = async (path: string): Promise<Response> =>
      fetch(`${base}${path}`, { method: 'POST', headers: { connection: 'close' } });

    try {
      // 1. A real mandate, handed to the CEO exactly as the console does.
      const command: ControlCommand = {
        commandId: `preview-instruct-${String(Date.now())}`,
        commandType: 'Agent.Instruct',
        actor: { operatorId: 'ceo-alex', displayName: 'Alex', positionId: 'ceo', kind: 'human' },
        target: { targetType: 'agent', targetId: 'ceo-alex' },
        reason: 'preview verification mandate',
        correlationId: `preview-${String(Date.now())}`,
        causationId: null,
        createdAtSim: 0,
        instruction: MANDATE,
      } as ControlCommand;
      const instructed = viewOf(
        await (await fetch(`${base}/command`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', connection: 'close' },
          body: JSON.stringify(command),
        })).json(),
      );
      expect(String(instructed['status']), JSON.stringify(instructed['failure'])).toBe('accepted');

      // 2. The workflow delivers the product: every step of the split plan finishes.
      const delivered = await waitFor(async () => {
        const tasks = (await (await get('/tasks')).json()) as readonly Json[];
        if (tasks.length < 2) return null;
        const finished = tasks.every((task) => ['completed', 'rejected', 'cancelled'].includes(String(task['status'])));
        return finished ? tasks : null;
      }, 'the workflow to deliver every step');

      // The delivery really is split across steps, which is why a preview composes the product.
      const anchor = delivered.find((task) => String(task['title']).toLowerCase() === 'frontend') ?? delivered[0];
      const anchorTaskId = String(viewOf(anchor)['taskId']);
      const record = viewOf(await (await get(`/tasks/${encodeURIComponent(anchorTaskId)}`)).json());
      expect(viewOf(record['result'])['data']).toBeDefined();

      // Delivered files remain readable, but preview requests do not execute them.
      const before = viewOf(await (await get(`/preview/${encodeURIComponent(anchorTaskId)}`)).json());
      expect(before).toMatchObject({ available: false, state: 'stopped', previewUrl: null });
      const denied = await post(`/preview/${encodeURIComponent(anchorTaskId)}/start`);
      expect(denied.status).toBe(403);
      expect(await denied.json()).toMatchObject({ error: 'preview_execution_disabled' });
      const after = viewOf(await (await get(`/tasks/${encodeURIComponent(anchorTaskId)}`)).json());
      expect(after['result']).toEqual(record['result']);
      const api = await Promise.all(['/snapshot', '/tasks', '/workflows'].map(async (path) => (await get(path)).status));
      expect(api).toEqual([200, 200, 200]);
    } finally {
      await server.close();
    }
  }, 120_000);

  it('answers 404 for a task the organization does not know', async () => {
    const server = await startApiServer(0, { requirePlanConfirmation: false,  tick: { activeIntervalMs: 5, idleIntervalMs: 25 }, eventLogPath: null });
    try {
      const base = `http://127.0.0.1:${String(server.port)}/api`;
      const missing = await fetch(`${base}/preview/task-unknown`, { headers: { connection: 'close' } });
      expect(missing.status).toBe(404);
      const started = await fetch(`${base}/preview/task-unknown/start`, { method: 'POST', headers: { connection: 'close' } });
      expect(started.status).toBe(403);
      // A path that is not an endpoint this API has must not be mistaken for a task id.
      const malformed = await fetch(`${base}/preview/task-unknown/restart`, { method: 'POST', headers: { connection: 'close' } });
      expect(malformed.status).toBe(404);
    } finally {
      await server.close();
    }
  }, 60_000);
});

