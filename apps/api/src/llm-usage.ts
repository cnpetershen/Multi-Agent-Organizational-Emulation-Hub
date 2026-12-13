interface UsageAttempt {
  readonly success: boolean;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
}

/** In-memory totals for one company runtime, not an invoice or a durable ledger. */
export interface LlmUsageSummary {
  readonly scope: 'current-runtime';
  readonly attempts: number;
  readonly failedAttempts: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly inputReportedAttempts: number;
  readonly outputReportedAttempts: number;
}

const isCount = (value: number | null): value is number =>
  value !== null && Number.isSafeInteger(value) && value >= 0;

export function createLlmUsageMeter() {
  let attempts = 0;
  let failedAttempts = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let inputReportedAttempts = 0;
  let outputReportedAttempts = 0;
  return {
    record(record: UsageAttempt): void {
      attempts += 1;
      if (!record.success) failedAttempts += 1;
      if (isCount(record.inputTokens)) { inputTokens += record.inputTokens; inputReportedAttempts += 1; }
      if (isCount(record.outputTokens)) { outputTokens += record.outputTokens; outputReportedAttempts += 1; }
    },
    snapshot(): LlmUsageSummary {
      return { scope: 'current-runtime', attempts, failedAttempts, inputTokens, outputTokens, inputReportedAttempts, outputReportedAttempts };
    },
  };
}
