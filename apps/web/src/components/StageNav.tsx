import { useEffect, useRef } from 'react';
import type { ConsoleControl, Page } from '../control';
import { useI18n, type MessageKey } from '../i18n';
import { SEVEN_STAGES, stagesActiveOnPage } from '../stages';

/**
 * Read-only seven-stage navigation on the mainline pages.
 *
 * Every button uses the official stage name from the same `theater.stages.*` catalogue as the
 * collaboration theater, so the label a visitor reads here is the one the audit trail uses.
 * Clicking only calls the console's existing `navigate`; no API, event, workflow or task state
 * is written. Planning intentionally marks stages 1 and 2 together: they are two steps of one
 * M3.3 page, not two competing destinations.
 */
export function StageNav({ control, page }: { readonly control: ConsoleControl; readonly page: Page }) {
  const { t } = useI18n();
  const listRef = useRef<HTMLOListElement | null>(null);
  const active = stagesActiveOnPage(page);

  // The seven steps form a horizontal rail on narrow screens. Keep the current step in view
  // when paging, resizing or changing language instead of leaving steps 4–7 off-screen.
  useEffect(() => {
    const list = listRef.current;
    if (list === null) return;
    const align = (): void => {
      const current = list.querySelector<HTMLElement>('.stage-nav-item.active');
      if (current === null) return;
      const listRect = list.getBoundingClientRect();
      const itemRect = current.getBoundingClientRect();
      const delta = (itemRect.left + itemRect.right) / 2 - (listRect.left + listRect.right) / 2;
      if (Math.abs(delta) > 1) list.scrollLeft += delta;
    };
    align();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(align);
    observer?.observe(list);
    window.addEventListener('resize', align);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', align);
    };
  }, [page]);

  if (active.length === 0) return null;

  const labelOf = (id: (typeof SEVEN_STAGES)[number]['id'], number: number): string =>
    `${t('stage.step', { number })} · ${t(`theater.stages.${id}` as MessageKey)}`;
  const current = SEVEN_STAGES.filter((stage) => active.includes(stage.id));

  return (
    <div
      className="stage-nav"
      role="navigation"
      aria-label={t('stage.nav.aria')}
      data-current-stage={active.join(' ')}
      data-testid="stage-nav"
    >
      <div className="stage-nav-head">
        <span className="field-label">{t('stage.nav.title')}</span>
        <span className="stage-nav-current">
          {current.map((stage) => labelOf(stage.id, stage.number)).join(' → ')}
        </span>
      </div>
      <ol className="stage-nav-list" ref={listRef}>
        {SEVEN_STAGES.map((stage) => {
          const isActive = active.includes(stage.id);
          const label = labelOf(stage.id, stage.number);
          return (
            <li key={stage.id}>
              <button
                type="button"
                className={`stage-nav-item${isActive ? ' active' : ''}`}
                data-stage-id={stage.id}
                data-stage-page={stage.page}
                aria-current={isActive ? 'step' : undefined}
                title={label}
                onClick={() => control.navigate(stage.page)}
              >
                <b className="stage-nav-step">{t('stage.step', { number: stage.number })}</b>
                <span className="stage-nav-name">{t(`theater.stages.${stage.id}` as MessageKey)}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
