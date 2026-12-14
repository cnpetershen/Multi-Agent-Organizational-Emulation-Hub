import { describe, expect, it } from 'vitest';
import { parseArgs, reviewContractSummary, sha256Text, validateFrozenSamples, validateLimits } from '../../scripts/run-blind-next.mjs';

describe('G2.1 frozen blind-next runner guards', () => {
  it('pins both frozen samples and their final three-bit proposals', () => {
    const samples = validateFrozenSamples();
    expect(samples.map((sample) => sample.id)).toEqual(['window-01', 'assembly-01']);
    expect(samples.every((sample) => /^[01]{3}$/u.test(sample.initialVote))).toBe(true);
    expect(samples.every((sample) => /^[0-9a-f]{64}$/u.test(sample.digest))).toBe(true);
    expect(sha256Text('window-01')).toMatch(/^[0-9a-f]{64}$/u);
  });

  it('keeps the frozen budget at 8 calls, 12000 tokens and 0.006 estimated USD', () => {
    expect(validateLimits()).toEqual({ calls: 8, tokens: 12000, estimatedUsd: 0.006 });
  });

  it('records the v3 review contract by digest', () => {
    const contract = reviewContractSummary();
    expect(contract.version).toBe('v3');
    expect(contract.attendanceSha256).toMatch(/^[0-9a-f]{64}$/u);
    expect(contract.charterSha256).toMatch(/^[0-9a-f]{64}$/u);
  });

  it('requires the explicit paid flag and a safe new run id for a live run', () => {
    expect(parseArgs(['--preflight'])).toEqual({ preflight: true, live: false, allowPaid: false, runId: null });
    expect(parseArgs(['--live', '--allow-paid-blind-trial', '--run-id', 'run-01'])).toEqual({
      preflight: false, live: true, allowPaid: true, runId: 'run-01',
    });
    expect(() => parseArgs(['--live', '--run-id', 'run-01'])).toThrow(/allow-paid-blind-trial/u);
    expect(() => parseArgs(['--preflight', '--live'])).toThrow(/cannot be combined/u);
    expect(() => parseArgs(['--live', '--allow-paid-blind-trial', '--run-id', '../escape'])).toThrow(/Run id/u);
  });
});
