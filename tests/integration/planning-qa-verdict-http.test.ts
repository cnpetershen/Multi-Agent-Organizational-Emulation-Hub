import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Keep the real scheduler and task/approval services. Only the QA model response is scripted.
const scenario = vi.hoisted(() => ({ verdict: undefined as unknown }));
vi.mock('../../apps/api/src/deterministic-cognition', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../apps/api/src/deterministic-cognition')>();
  return {
    ...real,
    deterministicCognitionText: (request: Parameters<typeof real.deterministicCognitionText>[0]) => {
      const text = real.deterministicCognitionText(request);
      const event = real.parseCognitionPrompt(request.prompt).event;
      const payload = event['payload'] as Record<string, unknown> | undefined;
      if (event['type'] !== 'Task.Assigned' || payload?.['capability'] !== 'testing') return text;
      const output = JSON.parse(text) as { plan: { steps: { action: string; args: { data?: Record<string, unknown> } }[] } };
      const data = output.plan.steps.find((step) => step.action === 'ProgressReport')?.args.data;
      if (data === undefined) throw new Error('QA mock did not produce a submission');
      if (scenario.verdict === undefined) delete data['passed'];
      else data['passed'] = scenario.verdict;
      return JSON.stringify(output);
    },
  };
});

import { startApiServer } from '../../apps/api/src/composition';

type Json = Record<string, unknown>;
const row = (value: unknown): Json => typeof value === 'object' && value !== null ? value as Json : {};
const rows = (value: unknown): Json[] => Array.isArray(value) ? value.map(row) : [];

describe('confirmed business plan QA verdict', () => {
  let server: Awaited<ReturnType<typeof startApiServer>> | undefined;
  let planningDir = '';
  afterEach(async () => {
    if (server !== undefined) await server.close();
    server = undefined;
    if (planningDir !== '') rmSync(planningDir, { recursive: true, force: true });
    planningDir = '';
  });

  it.each([
    { verdict: false, expected: 'failed', reason: 'passed=false' },
    { verdict: 'false', expected: 'failed', reason: 'boolean' },
    { verdict: undefined, expected: 'failed', reason: 'passed' },
    { verdict: true, expected: 'awaiting_approval', reason: null },
  ])('handles QA verdict case %#', async ({ verdict, expected, reason }) => {
    scenario.verdict = verdict;
    planningDir = mkdtempSync(join(tmpdir(), 'maoeh-qa-verdict-'));
    server = await startApiServer(0, {
      eventLogPath: null, planningDir, requirePlanConfirmation: true,
      tick: { activeIntervalMs: 60_000, idleIntervalMs: 60_000, pausedIntervalMs: 60_000 },
    });
    const base = `http://127.0.0.1:${String(server.port)}/api`;
    const request = async (path: string, method = 'GET', body?: unknown) => {
      const response = await fetch(`${base}${path}`, { method,
        headers: { 'content-type': 'application/json', connection: 'close' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: response.status, body: row(await response.json()) };
    };
    const analyzed = await request('/requirements/analyze', 'POST', { goal: 'Build a weekly report generator' });
    expect(analyzed.status).toBe(200);
    const requirementId = String(analyzed.body['requirementId']);
    const answers = Object.fromEntries(rows(analyzed.body['clarifications'])
      .filter((question) => question['blocking'] === true)
      .map((question) => [String(question['id']), 'Confirmed by the owner']));
    const updated = await request(`/requirements/${requirementId}`, 'PUT', {
      baseVersion: 1, patch: { title: 'Weekly report generator', deliverables: ['Web app'],
        acceptanceCriteria: ['Users can submit a report'],
        requiredCapabilities: ['technical_design', 'implementation', 'testing'], answers },
    });
    expect(updated.status).toBe(200);
    const confirmed = await request(`/requirements/${requirementId}/confirm`, 'POST', {
      version: updated.body['version'], answers, acknowledgeInferred: true,
    });
    expect(confirmed.status).toBe(200);
    const orchestration = await request('/orchestrations', 'POST', { requirementId, version: confirmed.body['version'] });
    expect(orchestration.status).toBe(200);
    const plan = await request('/plans', 'POST', { orchestrationId: orchestration.body['orchestrationId'] });
    expect(plan.status).toBe(200);
    const planId = String(plan.body['planId']);
    const confirmedPlan = await request(`/plans/${planId}/confirm`, 'POST', { baseVersion: plan.body['version'] });
    expect(confirmedPlan.status).toBe(200);
    const started = await request(`/plans/${planId}/start`, 'POST', { baseVersion: confirmedPlan.body['version'] });
    expect(started.status).toBe(200);
    const executionId = String(started.body['executionId']);
    let current: Json = {};
    for (let index = 0; index < 180; index += 1) {
      current = (await request(`/executions/${executionId}`)).body;
      if (current['status'] === 'failed' || current['status'] === 'awaiting_approval') break;
      expect((await fetch(`${base}/tick`, { method: 'POST' })).status).toBe(200);
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
    expect(current['status']).toBe(expected);
    const qa = rows(current['tasks']).find((task) => task['planNodeId'] === 'node-3');
    expect(qa).toBeDefined();
    if (reason !== null) {
      expect(qa?.['status']).toBe('rejected');
      expect(String(qa?.['rejectReason'])).toContain(reason);
      expect(row(current['approval'])['status']).not.toBe('open');
      const decision = await request(`/execution-approvals/${executionId}/decide`, 'POST', { action: 'approve' });
      expect(decision.status).not.toBe(200);
      const history = await request('/theater/history?limit=400');
      const types = rows(history.body['events']).map((event) => event['type']);
      expect(types).toContain('Workflow.StepRejected');
      expect(types).not.toContain('Workflow.ApprovalRequested');
    } else {
      expect(qa?.['status']).toBe('completed');
      expect(row(current['approval'])['status']).toBe('open');
    }
  }, 60_000);
});
