import { describe, expect, it } from 'vitest';
import { renderExperimentReport } from '../../scripts/render-experiment-report.mjs';

const base = { caseId: 'sample', repeat: 1, provider: '<img src=x onerror=alert(1)>', model: 'model & version', mode: 'mock',
  rubricId: 'r1', budgetTokens: 1000, budgetMs: 2000, status: 'completed', durationMs: 200,
  inputTokens: null, outputTokens: 0, passedCriteria: 1, totalCriteria: 2, evidenceRef: 'private-evidence-reference' };
const study = { schemaVersion: 1, runs: ['single', 'multi', 'maoeh'].map((arm) => ({ ...base, arm })) };

describe('static experiment report', () => {
  it('shows coverage and simulation mode without inventing missing token totals', () => {
    const html = renderExperimentReport(study);
    expect(html).toContain('模拟运行');
    expect(html).toContain('50%');
    expect(html).toContain('— / 0');
    expect(html).toContain('1 / 1 次有记录');
    expect(html).not.toContain('private-evidence-reference');
  });
  it('escapes input labels and contains no executable script', () => {
    const html = renderExperimentReport(study);
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toMatch(/<script\b/i);
    expect(html).toContain("default-src 'none'");
  });
  it('shows an empty state and excluded trials without fabricating scores', () => {
    const html = renderExperimentReport({ schemaVersion: 1, runs: [study.runs[0]] });
    expect(html).toContain('暂无可比较的配对试次');
    expect(html).toContain('missing_arm');
    expect(html).not.toContain('50%');
  });
  it('shows partial scoring coverage without drawing a comparison from unmatched scores', () => {
    const runs = study.runs.map((run) => run.arm === 'multi' ? { ...run, passedCriteria: null, totalCriteria: null } : run);
    const html = renderExperimentReport({ ...study, runs });
    expect(html).toContain('共同评分 0 / 1 次');
    expect(html).toContain('本组评分 1 / 1 次');
    expect(html).not.toContain('50%');
  });
});
