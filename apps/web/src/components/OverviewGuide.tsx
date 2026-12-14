import type { ConsoleControl, Page } from '../control';
import { Panel } from '../components';
import { useI18n, type MessageKey } from '../i18n';
import './overview-guide.css';

const OVERVIEW_GUIDE_STEPS: readonly { page: Page; title: MessageKey; detail: MessageKey }[] = [
  { page: 'Agents', title: 'overview.guide.team', detail: 'overview.guide.teamDetail' },
  { page: 'Tasks', title: 'overview.guide.work', detail: 'overview.guide.workDetail' },
  { page: 'Deliverables', title: 'overview.guide.delivery', detail: 'overview.guide.deliveryDetail' },
];

const GLOSSARY_TERMS = ['authority', 'duties', 'theater', 'canvas'] as const;

export function OverviewGuide({ navigate }: { navigate: ConsoleControl['navigate'] }) {
  const { t } = useI18n();
  return (
    <Panel title={t('overview.guide.title')} actions={<span className="muted">{t('overview.guide.hint')}</span>}>
      <nav aria-label={t('overview.guide.title')}>
        <ol className="overview-guide">
          {OVERVIEW_GUIDE_STEPS.map((step, index) => (
            <li key={step.page}>
              <button type="button" onClick={() => navigate(step.page)}>
                <span className="overview-guide-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <span className="overview-guide-copy"><b>{t(step.title)}</b><span>{t(step.detail)}</span></span>
                <span className="overview-guide-arrow" aria-hidden="true">→</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <details className="overview-glossary">
        <summary>{t('overview.glossary.title')}</summary>
        <dl>
          {GLOSSARY_TERMS.map((term) => (
            <div key={term}>
              <dt>{t(`overview.glossary.${term}.label`)}</dt>
              <dd>{t(`overview.glossary.${term}.detail`)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </Panel>
  );
}
