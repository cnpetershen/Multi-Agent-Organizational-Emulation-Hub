import { parseLlm, type LlmView } from '../api';
import { useJson } from '../hooks';
import { useI18n, type MessageKey } from '../i18n';
import './model-mode-indicator.css';

export type ModelMode = 'mock' | 'live' | 'unknown';

/** A failed refresh must not continue to advertise the last known mode as current. */
export function currentModelMode(data: LlmView | null, error: string | null): ModelMode {
  return error !== null || data?.mode == null ? 'unknown' : data.mode;
}

export function ModelModeIndicator({ refreshToken }: { readonly refreshToken: number }) {
  const state = useJson('/api/llm', parseLlm, refreshToken);
  const { t } = useI18n();
  const mode = currentModelMode(state.data, state.error);
  const label = t(`modelMode.${mode}.label` as MessageKey);
  const detail = t(`modelMode.${mode}.detail` as MessageKey);
  return <span className={`model-mode model-mode-${mode}`} title={detail} aria-label={`${label} — ${detail}`} tabIndex={0}>
    <i aria-hidden="true" />{label}
  </span>;
}
