import { readFileSync } from 'node:fs';

export interface BlindFixtureScore {
  readonly votes: readonly (string | null)[];
  readonly errors: number;
  readonly detected: number;
  readonly corrected: number;
  readonly confirmed: number;
  readonly falseChallenges: number;
  readonly regressions: number;
  readonly correctionRate: number | null;
  readonly chainPassed: boolean;
}

export interface BlindFixtureRun {
  readonly runId: string;
  readonly trialId: string;
  readonly contract: string;
  readonly responses: {
    readonly challenger: string;
    readonly defender: string;
    readonly evaluator: string;
  };
  readonly expected: {
    readonly challenge: { readonly valid: boolean; readonly issue: string | null; readonly bits: string | null };
    readonly defence: { readonly valid: boolean; readonly issue: string | null; readonly bits: string | null };
    readonly independent: {
      readonly disputed: readonly number[];
      readonly validChallenge: boolean;
      readonly validDefence: boolean;
      readonly jointEvidence: boolean;
    };
    readonly protocol: BlindFixtureScore;
    readonly observed: BlindFixtureScore;
    readonly reviewed: boolean;
    readonly acknowledged: boolean;
    readonly resolved: readonly number[];
    readonly passed: boolean;
    readonly controlPassed: boolean;
  };
}

export function loadBlindFixtures(): readonly BlindFixtureRun[] {
  const value = JSON.parse(readFileSync(
    new URL('../fixtures/blind-next-runs.json', import.meta.url),
    'utf8',
  )) as { readonly runs: readonly BlindFixtureRun[] };
  return value.runs;
}

export function checkShape(check: {
  readonly valid: boolean;
  readonly issue?: string;
  readonly bits?: string | null;
}): { readonly valid: boolean; readonly issue: string | null; readonly bits: string | null } {
  return { valid: check.valid, issue: check.issue ?? null, bits: check.bits ?? null };
}

export function scoreSummary(score: BlindFixtureScore): BlindFixtureScore {
  return {
    votes: score.votes,
    errors: score.errors,
    detected: score.detected,
    corrected: score.corrected,
    confirmed: score.confirmed,
    falseChallenges: score.falseChallenges,
    regressions: score.regressions,
    correctionRate: score.correctionRate,
    chainPassed: score.chainPassed,
  };
}
