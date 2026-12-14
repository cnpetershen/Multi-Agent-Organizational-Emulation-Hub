import { z } from 'zod';

/**
 * G1.3a — declarative acceptance contract and result/evidence shape.
 *
 * This module defines *what* a constrained browser check may ask for and *how* an executor must
 * report the outcome. It deliberately contains no browser, no process launch, no file execution and
 * no network code: the isolated executor described in
 * `docs/architecture/09-isolated-acceptance-execution.md` remains disabled until its security and
 * runtime gates pass.
 *
 * The action vocabulary is intentionally small and enumerated. A check cannot carry JavaScript,
 * shell commands, selectors used as code, arbitrary URLs, or natural-language programs. A browser
 * check without expressible actions is not rejected — it simply has no executable contract and must
 * be reported `not_run`, never `passed`.
 */

const boundedText = (max: number) => z.string().trim().min(1).max(max);

function safeRelativePath(value: string, ctx: z.RefinementCtx): void {
  if (value.includes('\\')) {
    ctx.addIssue({ code: 'custom', message: 'path must use forward slashes' });
    return;
  }
  if (value.includes(':')) {
    ctx.addIssue({ code: 'custom', message: 'path must not contain a scheme or drive letter' });
    return;
  }
  if (value.startsWith('/')) {
    ctx.addIssue({ code: 'custom', message: 'path must be relative to the delivered application root' });
    return;
  }
  const segments = value.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    ctx.addIssue({ code: 'custom', message: 'path must not contain empty, "." or ".." segments' });
  }
}

const SafeRelativePathSchema = z.string().min(1).max(300).superRefine(safeRelativePath);

export const DeclarativeBrowserActionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('open'), path: SafeRelativePathSchema }).strict(),
  z
    .object({
      kind: z.literal('fill'),
      label: boundedText(200),
      value: z.string().max(1000),
    })
    .strict(),
  z.object({ kind: z.literal('click'), label: boundedText(200) }).strict(),
  z.object({ kind: z.literal('expectText'), text: boundedText(1000) }).strict(),
  z.object({ kind: z.literal('expectVisible'), label: boundedText(200) }).strict(),
]);
export type DeclarativeBrowserAction = z.infer<typeof DeclarativeBrowserActionSchema>;

export const DeclarativeBrowserActionsSchema = z
  .array(DeclarativeBrowserActionSchema)
  .min(1)
  .max(20)
  .superRefine((actions, ctx) => {
    if (actions[0]?.kind !== 'open') {
      ctx.addIssue({ code: 'custom', path: [0], message: 'the first action must open a delivered page' });
    }
    if (!actions.some((action) => action.kind === 'expectText' || action.kind === 'expectVisible')) {
      ctx.addIssue({ code: 'custom', message: 'a browser check needs at least one visible/text assertion' });
    }
  });

export const ACCEPTANCE_RESULT_STATUSES = [
  'passed',
  'failed',
  'timed_out',
  'unavailable',
  'not_run',
] as const;
export type AcceptanceResultStatus = (typeof ACCEPTANCE_RESULT_STATUSES)[number];

export const ACCEPTANCE_ERROR_CATEGORIES = [
  'assertion',
  'wall_clock_timeout',
  'browser_unavailable',
  'scenario_exception',
  'security_violation',
  'unknown',
] as const;
export type AcceptanceErrorCategory = (typeof ACCEPTANCE_ERROR_CATEGORIES)[number];

export const ACCEPTANCE_ACTION_STATUSES = ['passed', 'failed', 'not_run'] as const;
export type AcceptanceActionStatus = (typeof ACCEPTANCE_ACTION_STATUSES)[number];

const Sha256Schema = z.string().regex(/^[a-f0-9]{64}$/u, 'sha256 must be 64 lowercase hex characters');

/**
 * Evidence is stored by the trusted executor; the result only carries an internal relative
 * reference and integrity metadata. It never embeds raw HTML or a host path.
 */
export const AcceptanceEvidenceRefSchema = z
  .object({
    evidenceId: z.string().min(1).max(80),
    kind: z.enum(['screenshot', 'log', 'text', 'trace']),
    ref: SafeRelativePathSchema,
    sha256: Sha256Schema.nullable(),
    bytes: z.number().int().min(0).max(5_000_000),
  })
  .strict();

export const AcceptanceActionOutcomeSchema = z
  .object({
    actionIndex: z.number().int().min(0).max(19),
    action: DeclarativeBrowserActionSchema,
    status: z.enum(ACCEPTANCE_ACTION_STATUSES),
    expected: boundedText(500),
    actual: z.string().max(1000).nullable(),
    durationMs: z.number().int().min(0).nullable(),
    errorCategory: z.enum(ACCEPTANCE_ERROR_CATEGORIES).nullable(),
  })
  .strict()
  .superRefine((outcome, ctx) => {
    if (outcome.status === 'passed' && outcome.errorCategory !== null) {
      ctx.addIssue({ code: 'custom', path: ['errorCategory'], message: 'a passed action cannot carry an error' });
    }
    if (outcome.status === 'failed' && outcome.errorCategory === null) {
      ctx.addIssue({ code: 'custom', path: ['errorCategory'], message: 'a failed action needs an error category' });
    }
    if (outcome.status === 'not_run' && outcome.errorCategory !== null) {
      ctx.addIssue({ code: 'custom', path: ['errorCategory'], message: 'a not_run action cannot carry an error' });
    }
  });

export const AcceptanceCheckOutcomeSchema = z
  .object({
    checkId: z.string().min(1).max(80),
    description: z.string().trim().max(500),
    status: z.enum(ACCEPTANCE_RESULT_STATUSES),
    errorCategory: z.enum(ACCEPTANCE_ERROR_CATEGORIES).nullable(),
    actions: z.array(AcceptanceActionOutcomeSchema).max(20),
    evidence: z.array(AcceptanceEvidenceRefSchema).max(12),
    startedAt: z.string().min(1).max(64),
    endedAt: z.string().min(1).max(64),
    durationMs: z.number().int().min(0),
  })
  .strict()
  .superRefine((check, ctx) => {
    if ((check.status === 'passed' || check.status === 'not_run') && check.errorCategory !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['errorCategory'],
        message: `a ${check.status} check cannot carry an error category`,
      });
    }
    if (
      (check.status === 'failed' ||
        check.status === 'timed_out' ||
        check.status === 'unavailable') &&
      check.errorCategory === null
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['errorCategory'],
        message: `a ${check.status} check needs an error category`,
      });
    }
    if (check.status === 'timed_out' && check.errorCategory !== 'wall_clock_timeout') {
      ctx.addIssue({
        code: 'custom',
        path: ['errorCategory'],
        message: 'a timed_out check must use wall_clock_timeout',
      });
    }
    if (check.status === 'unavailable' && check.errorCategory !== 'browser_unavailable') {
      ctx.addIssue({
        code: 'custom',
        path: ['errorCategory'],
        message: 'an unavailable check must use browser_unavailable',
      });
    }
    if (
      check.status === 'failed' &&
      (check.errorCategory === 'wall_clock_timeout' || check.errorCategory === 'browser_unavailable')
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['errorCategory'],
        message: 'timeouts and unavailable environments have their own result status',
      });
    }
    if (check.status === 'passed') {
      if (check.actions.length === 0) {
        ctx.addIssue({ code: 'custom', path: ['actions'], message: 'a passed check needs real action outcomes' });
      }
      if (check.actions.some((action) => action.status !== 'passed')) {
        ctx.addIssue({
          code: 'custom',
          path: ['actions'],
          message: 'a passed check cannot contain failed or not_run actions',
        });
      }
    }
    if (check.status === 'not_run' && check.actions.some((action) => action.status !== 'not_run')) {
      ctx.addIssue({
        code: 'custom',
        path: ['actions'],
        message: 'a not_run check cannot contain executed action outcomes',
      });
    }
    const evidenceBytes = check.evidence.reduce((total, entry) => total + entry.bytes, 0);
    if (evidenceBytes > 20_000_000) {
      ctx.addIssue({ code: 'custom', path: ['evidence'], message: 'evidence exceeds the 20 MB per-check budget' });
    }
    const actionIndexes = new Set<number>();
    for (const [index, action] of check.actions.entries()) {
      if (actionIndexes.has(action.actionIndex)) {
        ctx.addIssue({
          code: 'custom',
          path: ['actions', index, 'actionIndex'],
          message: 'actionIndex must be unique within a check',
        });
      }
      actionIndexes.add(action.actionIndex);
    }
  });

/**
 * A run result has no top-level `status`: the overall verdict is always derived from its checks so
 * a caller cannot claim "passed" while a check is failed, unavailable or not run.
 */
export const AcceptanceRunResultSchema = z
  .object({
    schemaVersion: z.literal(1),
    runId: z.string().min(1).max(80),
    companyId: z.string().min(1).max(64),
    requirementId: z.string().min(1).max(64),
    requirementVersion: z.number().int().min(1),
    planId: z.string().min(1).max(64),
    planVersion: z.number().int().min(1),
    workflowInstanceId: z.string().min(1).max(64).nullable(),
    taskId: z.string().min(1).max(64),
    deliveryDigest: Sha256Schema,
    executorVersion: z.string().min(1).max(120),
    startedAt: z.string().min(1).max(64),
    endedAt: z.string().min(1).max(64),
    durationMs: z.number().int().min(0),
    checks: z.array(AcceptanceCheckOutcomeSchema).min(1).max(30),
  })
  .strict()
  .superRefine((result, ctx) => {
    const seen = new Set<string>();
    for (const [index, check] of result.checks.entries()) {
      if (seen.has(check.checkId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['checks', index, 'checkId'],
          message: 'checkId must be unique within a run',
        });
      }
      seen.add(check.checkId);
    }
  });

export type AcceptanceEvidenceRef = z.infer<typeof AcceptanceEvidenceRefSchema>;
export type AcceptanceActionOutcome = z.infer<typeof AcceptanceActionOutcomeSchema>;
export type AcceptanceCheckOutcome = z.infer<typeof AcceptanceCheckOutcomeSchema>;
export type AcceptanceRunResult = z.infer<typeof AcceptanceRunResultSchema>;

export interface AcceptanceResultSummary {
  readonly overall: AcceptanceResultStatus;
  readonly checkCount: number;
  readonly counts: Readonly<Record<AcceptanceResultStatus, number>>;
  readonly passedCheckIds: readonly string[];
  readonly nonPassingCheckIds: readonly string[];
}

/**
 * Derive an overall status. Failure is never hidden by more successful checks, and `not_run` never
 * becomes `passed`. Precedence: failed > timed_out > unavailable > not_run > passed.
 */
export function summarizeAcceptanceResult(result: AcceptanceRunResult): AcceptanceResultSummary {
  const counts: Record<AcceptanceResultStatus, number> = {
    passed: 0,
    failed: 0,
    timed_out: 0,
    unavailable: 0,
    not_run: 0,
  };
  for (const check of result.checks) counts[check.status] += 1;
  const overall =
    (['failed', 'timed_out', 'unavailable', 'not_run'] as const).find(
      (status) => counts[status] > 0,
    ) ?? 'passed';
  return {
    overall,
    checkCount: result.checks.length,
    counts,
    passedCheckIds: result.checks
      .filter((check) => check.status === 'passed')
      .map((check) => check.checkId),
    nonPassingCheckIds: result.checks
      .filter((check) => check.status !== 'passed')
      .map((check) => check.checkId),
  };
}

/**
 * Structural adapter to the existing G1.4 `FailureEvidence` input. `not_run` and `passed` produce
 * no failure evidence, so an unavailable/not-run executor cannot trigger a fabricated rework claim.
 */
export interface AcceptanceFailureEvidence {
  readonly runId: string;
  readonly status: 'failed' | 'timed_out' | 'exception' | 'unavailable';
  readonly failedStep: string | null;
  readonly errorCategory: string | null;
  readonly location: string | null;
}

export function acceptanceFailureEvidence(
  result: AcceptanceRunResult,
): AcceptanceFailureEvidence | null {
  const summary = summarizeAcceptanceResult(result);
  if (summary.overall === 'passed' || summary.overall === 'not_run') return null;
  const failedCheck =
    result.checks.find((check) => check.status === summary.overall) ??
    result.checks.find((check) => check.status !== 'passed');
  if (failedCheck === undefined) return null;
  const status: AcceptanceFailureEvidence['status'] =
    failedCheck.status === 'timed_out'
      ? 'timed_out'
      : failedCheck.status === 'unavailable'
        ? 'unavailable'
        : failedCheck.errorCategory === 'scenario_exception'
          ? 'exception'
          : 'failed';
  return {
    runId: result.runId,
    status,
    failedStep: failedCheck.checkId,
    errorCategory: failedCheck.errorCategory,
    location: `${failedCheck.checkId}:${failedCheck.errorCategory ?? 'unknown'}`,
  };
}
