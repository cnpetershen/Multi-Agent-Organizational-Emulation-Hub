import { parseLlm, type LlmView } from '../api';
import { Panel } from '../components';
import { useJson } from '../hooks';
import { useI18n } from '../i18n';
import { llmUsageDisplay } from '../llm-usage';
import './llm-usage.css';

/** The counters cover the current company runtime, not historical usage or money charged. */
export function LlmUsageContent({ data, error }: { readonly data: LlmView | null; readonly error: string | null }) {
  const { t } = useI18n();
  const display = llmUsageDisplay(data, error);
  if (display === null) return <p className="llm-usage-note">{t('llmUsage.unavailable')}</p>;
  const { usage, simulated } = display;
  return <div className="llm-usage-content">
    <div className="llm-usage-grid">
      <div><span>{t('llmUsage.attempts')}</span><strong>{usage.attempts}</strong></div>
      <div><span>{t('llmUsage.failed')}</span><strong>{usage.failedAttempts}</strong></div>
      <div><span>{t('llmUsage.input')}</span><strong>{display.input ?? '—'}</strong><small>{!simulated && t('llmUsage.reported', { reported: usage.inputReportedAttempts, total: usage.attempts })}</small></div>
      <div><span>{t('llmUsage.output')}</span><strong>{display.output ?? '—'}</strong><small>{!simulated && t('llmUsage.reported', { reported: usage.outputReportedAttempts, total: usage.attempts })}</small></div>
    </div>
    <p className="llm-usage-note">{simulated ? t('llmUsage.mockNote') : t('llmUsage.liveNote')}</p>
    <p className="llm-usage-note">{t('llmUsage.scopeNote')}</p>
  </div>;
}

export function LlmUsagePanel({ refreshToken }: { readonly refreshToken: number }) {
  const { t } = useI18n();
  const state = useJson('/api/llm', parseLlm, refreshToken);
  return <Panel title={t('llmUsage.title')}><LlmUsageContent data={state.data} error={state.error} /></Panel>;
}
