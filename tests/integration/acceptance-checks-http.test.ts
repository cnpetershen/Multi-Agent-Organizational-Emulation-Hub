import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { startApiServer } from '../../apps/api/src/composition';

describe('structured acceptance checks', () => {
  it('versions checks, rejects inconsistent inputs, survives restart and supports legacy clients', async () => {
    const planningDir = mkdtempSync(join(tmpdir(), 'maoeh-acceptance-'));
    const options = { eventLogPath: null, planningDir, tick: { activeIntervalMs: 60_000, idleIntervalMs: 60_000, pausedIntervalMs: 60_000 } };
    let server = await startApiServer(0, options);
    const request = async (path: string, method = 'GET', body?: unknown) => {
      const response = await fetch(`http://127.0.0.1:${String(server.port)}/api${path}`, {
        method, headers: { 'content-type': 'application/json', connection: 'close' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, body: await response.json() as Record<string, unknown> };
    };
    try {
      const created = await request('/requirements/analyze', 'POST', { goal: 'Build a registration page' });
      const path = `/requirements/${encodeURIComponent(String(created.body['requirementId']))}`;
      const check = {
        id: 'check-1',
        description: 'Reject duplicates',
        procedure: 'Submit the same name twice',
        expected: 'Second submission is rejected',
        method: 'browser',
        actions: [
          { kind: 'open', path: 'index.html' },
          { kind: 'fill', label: 'Name', value: 'Ada' },
          { kind: 'click', label: 'Submit' },
          { kind: 'expectText', text: 'Second submission is rejected' },
        ],
      };
      const saved = await request(path, 'PUT', { baseVersion: 1, patch: { acceptanceChecks: [check] } });
      expect(saved.status).toBe(200);
      expect(saved.body['acceptanceCriteria']).toEqual([check.description]);
      expect(saved.body['acceptanceChecks']).toEqual([check]);
      const duplicates = await request(path, 'PUT', { baseVersion: 2, patch: { acceptanceChecks: [check, check] } });
      expect(duplicates.status).toBe(400);
      const conflict = await request(path, 'PUT', { baseVersion: 2, patch: { acceptanceCriteria: ['Different'], acceptanceChecks: [check] } });
      expect(conflict.status).toBe(400);
      const blank = await request(path, 'PUT', { baseVersion: 2, patch: { acceptanceChecks: [{ ...check, description: ' ' }] } });
      expect(blank.status).toBe(400);
      const unsafe = await request(path, 'PUT', {
        baseVersion: 2,
        patch: { acceptanceChecks: [{ ...check, actions: [{ kind: 'open', path: '../secret.html' }] }] },
      });
      expect(unsafe.status).toBe(400);
      const noAssertion = await request(path, 'PUT', {
        baseVersion: 2,
        patch: { acceptanceChecks: [{ ...check, actions: [{ kind: 'open', path: 'index.html' }, { kind: 'click', label: 'Submit' }] }] },
      });
      expect(noAssertion.status).toBe(400);
      const manualActions = await request(path, 'PUT', {
        baseVersion: 2,
        patch: { acceptanceChecks: [{ ...check, method: 'manual' }] },
      });
      expect(manualActions.status).toBe(400);
      const legacy = await request(path, 'PUT', { baseVersion: 2, patch: { acceptanceCriteria: [check.description, 'Export CSV'] } });
      expect(legacy.status).toBe(200);
      expect((legacy.body['acceptanceChecks'] as unknown[])[0]).toEqual(check);
      await server.close();
      server = await startApiServer(0, options);
      const loaded = await request(path);
      const versions = loaded.body['versions'] as Record<string, unknown>[];
      expect(versions.find((version) => version['version'] === 2)?.['acceptanceChecks']).toEqual([check]);
      expect(versions.find((version) => version['version'] === 3)?.['acceptanceCriteria']).toEqual(['Reject duplicates', 'Export CSV']);
      const current = versions.find((version) => version['version'] === 3)!;
      const answers = Object.fromEntries((current['clarifications'] as Record<string, unknown>[])
        .filter((question) => question['blocking'] === true)
        .map((question) => [String(question['id']), 'Confirmed by the project owner']));
      const ready = await request(path, 'PUT', { baseVersion: 3, patch: {
        deliverables: ['Registration page'], requiredCapabilities: ['implementation', 'testing'], answers,
      } });
      const confirmed = await request(`${path}/confirm`, 'POST', { version: ready.body['version'], acknowledgeInferred: true });
      expect(confirmed.status).toBe(200);
      expect((confirmed.body['acceptanceChecks'] as unknown[])[0]).toEqual(check);
      const orchestration = await request('/orchestrations', 'POST', {
        requirementId: created.body['requirementId'], version: confirmed.body['version'],
      });
      expect(orchestration.status).toBe(200);
      expect(orchestration.body['requirementVersion']).toBe(confirmed.body['version']);
      const tasks = (orchestration.body['nodes'] as Record<string, unknown>[]).filter((node) => node['kind'] === 'task');
      expect(tasks.length).toBeGreaterThan(0);
      expect(tasks.every((task) => (task['acceptance'] as string[]).includes(check.description))).toBe(true);
    } finally {
      await server.close();
      rmSync(planningDir, { recursive: true, force: true });
    }
  });
});
