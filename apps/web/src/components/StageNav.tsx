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
  const { t, locale } = useI18n();
  const listRef = useRef<HTMLOListElement | null>(null);
  const active = stagesActiveOnPage(page);

  // The seven steps form a horizontal rail on narrow screens. Keep the current step(s) in view
  // when paging, resizing or changing language instead of leaving steps off-screen. Locale is an
  // explicit dependency: English labels are wider and change the scrollable width without
  // changing the rail's border box, so a ResizeObserver alone would miss the reflow.
  useEffect(() => {
    const list = listRef.current;
    if (list === null) return;
    const align = (): void => {
      const current = [...list.querySelectorAll<HTMLElement>('.stage-nav-item.active')];
      if (current.length === 0) return;
      const listRect = list.getBoundingClientRect();
      const first = current[0];
      const last = current[current.length - 1];
      if (first === undefined || last === undefined) return;
      const firstRect = first.getBoundingClientRect();
      const lastRect = last.getBoundingClientRect();
      const delta = (firstRect.left + lastRect.right) / 2 - (listRect.left + listRect.right) / 2;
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
  }, [page, locale]);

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
