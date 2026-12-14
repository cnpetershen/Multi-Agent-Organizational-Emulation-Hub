import type { RequirementPlanView } from '../planning';
import { requirementChanges } from '../requirement-diff';
import { useI18n, type MessageKey } from '../i18n';
import './requirement-version-diff.css';

export function RequirementVersionDiff({ before, after }: { readonly before: RequirementPlanView; readonly after: RequirementPlanView }) {
  const { t } = useI18n();
  const labels = {
    procedure: t('requirementDiff.procedure'), expected: t('requirementDiff.expected'), method: t('requirementDiff.method'),
    manual: t('requirementDiff.manual'), browser: t('requirementDiff.browser'), blocking: t('requirementDiff.blocking'),
    optional: t('requirementDiff.optional'), answer: t('requirementDiff.answer'), mitigation: t('requirementDiff.mitigation'),
    actions: t('requirementDiff.actions'),
  };
  const changes = requirementChanges(before, after, labels);
  return <details className="requirement-diff">
    <summary><b>{t('requirementDiff.title')}</b><span>{t('requirementDiff.versions', { before: before.version, after: after.version, count: changes.length })}</span></summary>
    <p>{t('requirementDiff.savedOnly')}</p>
    {changes.length === 0 ? <p>{t('requirementDiff.noChanges')}</p> : <div className="requirement-diff-list">
      {changes.map((change) => <section className="requirement-diff-item" key={change.field}>
        <h4>{t(`requirementDiff.fields.${change.field}` as MessageKey)}</h4>
        <div className="requirement-diff-sides">
          {([['before', change.before], ['after', change.after]] as const).map(([side, entries]) => <div key={side}>
            <small>{t(`requirementDiff.${side}` as MessageKey)}</small>
            {entries.length === 0 ? <span className="requirement-diff-empty">—</span> : <ul>{entries.map((entry, index) => <li key={index}>{entry}</li>)}</ul>}
          </div>)}
        </div>
      </section>)}
    </div>}
  </details>;
}
