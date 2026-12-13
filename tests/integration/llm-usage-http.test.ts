import { describe, expect, it } from 'vitest';
import { createCallBudget } from '@maoeh/llm-gateway';
import { startApiServer } from '../../apps/api/src/composition';
import { testActorContext } from '../helpers/cognition-fixtures';

describe('runtime usage HTTP projection', () => {
  it('exposes current runtime attempts and keeps another runtime separate', async () => {
    const options = { eventLogPath: null, tick: { activeIntervalMs: 60_000, idleIntervalMs: 60_000, pausedIntervalMs: 60_000 } };
    const first = await startApiServer(0, options);
    const second = await startApiServer(0, options);
    try {
      const call = await first.runtime.gateway.generate({ actorContext: testActorContext(), budget: createCallBudget(1),
        request: { requestId: 'usage-test', system: 'system', prompt: 'prompt' } });
      expect(call.ok).toBe(true);
      const read = async (port: number) => (await (await fetch(`http://127.0.0.1:${String(port)}/api/llm`)).json()) as { mode: string; usage: Record<string, unknown> };
      const one = await read(first.port);
      const two = await read(second.port);
      expect(one.mode).toBe('mock');
      expect(one.usage).toMatchObject({ scope: 'current-runtime', attempts: 1, failedAttempts: 0, inputReportedAttempts: 1 });
      expect(two.usage).toMatchObject({ scope: 'current-runtime', attempts: 0 });
    } finally {
      await first.close();
      await second.close();
    }
  });
});
