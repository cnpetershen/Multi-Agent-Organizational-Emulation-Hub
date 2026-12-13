import { describe, expect, it } from 'vitest';
import { createCallBudget, createLlmGateway, type LlmProvider } from '@maoeh/llm-gateway';
import { createLlmUsageMeter } from '../../../apps/api/src/llm-usage';
import { testActorContext } from '../../helpers/cognition-fixtures';

describe('per-runtime provider usage', () => {
  it('counts real retry attempts and keeps unreported tokens distinct from zero', async () => {
    let attempt = 0;
    const provider: LlmProvider = { name: 'fixture', async generate() {
      attempt += 1;
      if (attempt === 1) return { ok: false, error: { code: 'provider_error', issues: [] } };
      return { ok: true, value: { text: 'ok', provider: 'fixture', model: 'test', latencyMs: 0, inputTokens: 12 } };
    } };
    const meter = createLlmUsageMeter();
    const other = createLlmUsageMeter();
    const gateway = createLlmGateway({ providers: [provider], defaultProvider: 'fixture', maxAttempts: 2, onAttempt: meter.record });
    const result = await gateway.generate({ actorContext: testActorContext(), budget: createCallBudget(2),
      request: { requestId: 'retry', system: 'system', prompt: 'prompt' } });
    expect(result.ok).toBe(true);
    expect(meter.snapshot()).toEqual({ scope: 'current-runtime', attempts: 2, failedAttempts: 1,
      inputTokens: 12, outputTokens: 0, inputReportedAttempts: 1, outputReportedAttempts: 0 });
    expect(other.snapshot().attempts).toBe(0);
  });

  it('does not let an observation failure change inference', async () => {
    const provider: LlmProvider = { name: 'fixture', async generate() {
      return { ok: true, value: { text: 'ok', provider: 'fixture', model: 'test', latencyMs: 0 } };
    } };
    const gateway = createLlmGateway({ providers: [provider], defaultProvider: 'fixture', onAttempt: () => { throw new Error('observer'); } });
    const result = await gateway.generate({ actorContext: testActorContext(), budget: createCallBudget(1),
      request: { requestId: 'observer', system: 'system', prompt: 'prompt' } });
    expect(result.ok).toBe(true);
  });

  it('counts a reported zero, but excludes malformed usage values', () => {
    const meter = createLlmUsageMeter();
    meter.record({ success: true, inputTokens: 0, outputTokens: -1 });
    expect(meter.snapshot()).toMatchObject({ attempts: 1, inputTokens: 0, inputReportedAttempts: 1,
      outputTokens: 0, outputReportedAttempts: 0 });
  });
});
