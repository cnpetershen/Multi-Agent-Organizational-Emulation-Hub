import { useI18n } from './i18n';
import type { PreviewStatus } from './preview';

export interface PreviewController {
  readonly status: PreviewStatus | null;
  readonly busy: boolean;
  readonly error: string | null;
  readonly start: () => void;
  readonly stop: () => void;
  readonly rerun: () => void;
  readonly reload: () => void;
}

/** No request can start a delivered program until isolated execution is available. */
export function usePreview(taskId: string, _refreshToken: number): PreviewController {
  void _refreshToken;
  const { t } = useI18n();
  const status: PreviewStatus = {
    available: false, state: 'stopped', taskId, projectName: '', runCommand: '', plan: 'none',
    note: null, previewUrl: null, error: t('results.preview.isolationPending'), startedAt: null,
    logs: [], sources: [], skipped: [],
  };
  const unavailable = (): void => {};
  return { status, busy: false, error: null, start: unavailable, stop: unavailable, rerun: unavailable, reload: unavailable };
}
