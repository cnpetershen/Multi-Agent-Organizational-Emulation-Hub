import type { AcceptanceCheckView } from '../planning';
import './acceptance-checks.css';

interface Props {
  readonly checks: readonly AcceptanceCheckView[];
  readonly editable: boolean;
  readonly locale: 'zh-CN' | 'en-US';
  readonly onChange: (checks: readonly AcceptanceCheckView[]) => void;
}

export function AcceptanceChecksEditor({ checks, editable, locale, onChange }: Props) {
  const zh = locale === 'zh-CN';
  const copy = zh ? {
    title: '验收标准', hint: '记录检查步骤和预期结果；保存标准不会自动执行测试。',
    empty: '还没有验收标准，请添加一条。', add: '添加标准', remove: '删除',
    description: '检查什么', procedure: '验证步骤', expected: '预期结果', method: '验证方式',
    descriptionHint: '例如：重复报名应被拦截', procedureHint: '描述具体操作步骤',
    expectedHint: '描述可观察的结果', manual: '人工检查', browser: '浏览器检查（待执行）',
    actions: '声明式动作',
  } : {
    title: 'Acceptance criteria', hint: 'Record the steps and expected result; saving does not run a test.',
    empty: 'No criteria yet. Add one to get started.', add: 'Add criterion', remove: 'Remove',
    description: 'What to check', procedure: 'Verification steps', expected: 'Expected result', method: 'Verification method',
    descriptionHint: 'E.g. duplicate registrations are rejected', procedureHint: 'Describe the steps',
    expectedHint: 'Describe the observable result', manual: 'Manual review', browser: 'Browser check (not yet run)',
    actions: 'Declarative actions',
  };
  const update = (id: string, patch: Partial<AcceptanceCheckView>): void =>
    onChange(checks.map((check) => check.id === id ? { ...check, ...patch } : check));
  const actionText = (action: NonNullable<AcceptanceCheckView['actions']>[number]): string => {
    switch (action.kind) {
      case 'open': return `open ${action.path}`;
      case 'fill': return `fill ${action.label}`;
      case 'click': return `click ${action.label}`;
      case 'expectText': return `expectText ${action.text}`;
      case 'expectVisible': return `expectVisible ${action.label}`;
    }
  };
  return (
    <section className="acceptance-editor wide" aria-label={copy.title}>
      <div className="acceptance-editor-head">
        <div><h4>{copy.title}</h4><p>{copy.hint}</p></div>
        <span className="acceptance-count">{checks.length} / 30</span>
      </div>
      {checks.length === 0 && <p className="acceptance-empty">{copy.empty}</p>}
      <div className="acceptance-list">
        {checks.map((check, index) => (
          <div className="acceptance-card" key={check.id}>
            <div className="acceptance-card-head">
              <b>{String(index + 1).padStart(2, '0')}</b>
              {editable && <button type="button" onClick={() => onChange(checks.filter((item) => item.id !== check.id))}
                aria-label={`${copy.remove} ${String(index + 1)}`}>{copy.remove}</button>}
            </div>
            <div className="acceptance-card-fields">
              <label className="acceptance-description"><span>{copy.description}</span>
                <input value={check.description} maxLength={500} placeholder={copy.descriptionHint} disabled={!editable}
                  onChange={(event) => update(check.id, { description: event.target.value })} />
              </label>
              <label><span>{copy.procedure}</span>
                <textarea rows={2} maxLength={2000} value={check.procedure} placeholder={copy.procedureHint} disabled={!editable}
                  onChange={(event) => update(check.id, { procedure: event.target.value })} />
              </label>
              <label><span>{copy.expected}</span>
                <textarea rows={2} maxLength={2000} value={check.expected} placeholder={copy.expectedHint} disabled={!editable}
                  onChange={(event) => update(check.id, { expected: event.target.value })} />
              </label>
              <label className="acceptance-description"><span>{copy.method}</span>
                <select value={check.method} disabled={!editable} onChange={(event) => {
                  if (event.target.value !== 'browser') {
                    // Manual checks must not carry browser actions; switching back to manual drops
                    // the action contract so saving cannot fail with a 400 from the API.
                    onChange(checks.map((item) => item.id === check.id
                      ? { id: item.id, description: item.description, procedure: item.procedure, expected: item.expected, method: 'manual' as const }
                      : item));
                    return;
                  }
                  update(check.id, { method: 'browser' });
                }}>
                  <option value="manual">{copy.manual}</option><option value="browser">{copy.browser}</option>
                </select>
              </label>
            </div>
            {check.actions !== undefined && check.actions.length > 0 && (
              <p className="acceptance-actions-note">
                <span>{copy.actions}</span>
                {check.actions.map(actionText).join(' → ')}
              </p>
            )}
          </div>
        ))}
      </div>
      {editable && <div className="planning-actions"><button type="button" disabled={checks.length >= 30}
        onClick={() => onChange([...checks, { id: Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16).padStart(8, '0')).join(''), description: '', procedure: '', expected: '', method: 'manual' }])}>+ {copy.add}</button></div>}
    </section>
  );
}
