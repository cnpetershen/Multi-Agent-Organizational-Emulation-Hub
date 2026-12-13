import type { LlmUsageView, LlmView } from './api';

export interface LlmUsageDisplay {
  readonly usage: LlmUsageView;
  readonly simulated: boolean;
  readonly input: number | null;
  readonly output: number | null;
}

/** Unknown, stale and simulated usage must never be presented as real token totals. */
export function llmUsageDisplay(data: LlmView | null, error: string | null): LlmUsageDisplay | null {
  if (error !== null || data === null || data.mode === null || data.usage === null) return null;
  const simulated = data.mode === 'mock';
  const usage = data.usage;
  return { usage, simulated,
    input: simulated || usage.inputReportedAttempts === 0 ? null : usage.inputTokens,
    output: simulated || usage.outputReportedAttempts === 0 ? null : usage.outputTokens };
}
