import type { AcceptanceCheckView, RequirementPlanView } from './planning';

export type RequirementChangeField = 'title' | 'background' | 'audience' | 'constraints' | 'inScope' | 'outOfScope' | 'deliverables' | 'acceptance' | 'capabilities' | 'risks' | 'clarifications' | 'gaps';
export interface RequirementChange {
  readonly field: RequirementChangeField;
  readonly before: readonly string[];
  readonly after: readonly string[];
}

type Labels = { readonly procedure: string; readonly expected: string; readonly method: string; readonly manual: string; readonly browser: string; readonly blocking: string; readonly optional: string; readonly answer: string; readonly mitigation: string; readonly actions?: string };

export function previousRequirementVersion(versions: readonly RequirementPlanView[], selected: RequirementPlanView): RequirementPlanView | null {
  return versions.filter((entry) => entry.version < selected.version).reduce<RequirementPlanView | null>(
    (previous, entry) => previous === null || entry.version > previous.version ? entry : previous, null,
  );
}

function checkText(check: AcceptanceCheckView, labels: Labels): string {
  const rows = [check.description];
  if (check.procedure !== '') rows.push(`${labels.procedure}: ${check.procedure}`);
  if (check.expected !== '') rows.push(`${labels.expected}: ${check.expected}`);
  rows.push(`${labels.method}: ${check.method === 'browser' ? labels.browser : labels.manual}`);
  if (check.actions !== undefined && check.actions.length > 0) {
    rows.push(`${labels.actions ?? 'Actions'}: ${JSON.stringify(check.actions)}`);
  }
  return rows.join('\n');
}

/** Compare saved requirement contents only; status and uncommitted form edits are not inferred. */
export function requirementChanges(before: RequirementPlanView, after: RequirementPlanView, labels: Labels): RequirementChange[] {
  const project = (plan: RequirementPlanView): Record<RequirementChangeField, readonly string[]> => ({
    title: [plan.title], background: plan.background === null ? [] : [plan.background],
    audience: plan.audience, constraints: plan.constraints, inScope: plan.scope.inScope,
    outOfScope: plan.scope.outOfScope, deliverables: plan.deliverables,
    acceptance: plan.acceptanceChecks.map((check) => checkText(check, labels)),
    capabilities: plan.requiredCapabilities,
    risks: plan.risks.map((risk) => [risk.risk, risk.severity, risk.mitigation === null ? '' : `${labels.mitigation}: ${risk.mitigation}`].filter(Boolean).join('\n')),
    clarifications: plan.clarifications.map((item) => [item.question, item.why, item.blocking ? labels.blocking : labels.optional, item.answer === null ? '' : `${labels.answer}: ${item.answer}`].filter(Boolean).join('\n')),
    gaps: plan.gaps.map((gap) => [gap.area, gap.detail, gap.blocking ? labels.blocking : labels.optional].join('\n')),
  });
  const oldFields = project(before);
  const newFields = project(after);
  return (Object.keys(oldFields) as RequirementChangeField[]).flatMap((field) =>
    JSON.stringify(oldFields[field]) === JSON.stringify(newFields[field]) ? [] : [{ field, before: oldFields[field], after: newFields[field] }]);
}
