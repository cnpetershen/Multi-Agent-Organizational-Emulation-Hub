import { describe, expect, it } from 'vitest';
import { parseLlm } from '../../../apps/web/src/api';
import { llmUsageDisplay } from '../../../apps/web/src/llm-usage';

const usage = { scope: 'current-runtime', attempts: 2, failedAttempts: 1, inputTokens: 12, outputTokens: 0, inputReportedAttempts: 1, outputReportedAttempts: 0 };

describe('runtime usage display', () => {
  it('shows partial live usage with its coverage instead of claiming a full bill', () => {
    expect(llmUsageDisplay(parseLlm({ mode: 'live', usage }), null)).toMatchObject({
      input: 12, output: null, simulated: false, usage: { attempts: 2, inputReportedAttempts: 1 },
    });
  });
  it('does not present mock numbers or stale data as real usage', () => {
    expect(llmUsageDisplay(parseLlm({ mode: 'mock', usage }), null)).toMatchObject({ input: null, output: null, simulated: true });
    expect(llmUsageDisplay(parseLlm({ mode: 'live', usage }), 'offline')).toBeNull();
  });
  it('rejects malformed or inconsistent usage data', () => {
    expect(parseLlm({ usage: { ...usage, failedAttempts: 3 } }).usage).toBeNull();
    expect(parseLlm({ usage: { ...usage, inputTokens: -1 } }).usage).toBeNull();
  });
});
