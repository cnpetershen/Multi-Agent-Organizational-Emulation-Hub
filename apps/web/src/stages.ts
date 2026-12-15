import type { Page } from './control';
import { THEATER_STAGES, type TheaterStage } from './theater';

/**
 * The seven-stage business mainline: one source of truth for the stage-bar navigation.
 *
 * Stage names and order come from `THEATER_STAGES` (the same keys the collaboration theater
 * uses), while this module only maps each stage to its primary operator page. M3.4's planning
 * page covers both discovery and orchestration; the remaining stages have one primary page.
 * Page-specific work (Tasks/Deliverables/Results, generic Approvals) stays reachable from the
 * sidebar; it does not redefine the seven-stage flow.
 */

export interface SevenStageStep {
  readonly id: TheaterStage;
  readonly number: number;
  readonly page: Page;
}

const STAGE_PAGE: Readonly<Record<TheaterStage, Page>> = {
  sandbox: 'Planning',
  orchestration: 'Planning',
  canvas: 'PlanCanvas',
  implementation: 'Workflows',
  approval: 'DeliveryApproval',
  promotion: 'Promotion',
  release: 'Publication',
};

export const SEVEN_STAGES: readonly SevenStageStep[] = THEATER_STAGES.map((id, index) => ({
  id,
  number: index + 1,
  page: STAGE_PAGE[id],
}));

/** Primary pages where the seven-stage bar is rendered, keyed back to their active stage(s). */
export const STAGE_BY_PAGE: Readonly<Partial<Record<Page, readonly TheaterStage[]>>> = {
  Planning: ['sandbox', 'orchestration'],
  PlanCanvas: ['canvas'],
  Workflows: ['implementation'],
  DeliveryApproval: ['approval'],
  Promotion: ['promotion'],
  Publication: ['release'],
};

/** A page may cover more than one stage (Planning covers stages 1 and 2). */
export function stagesActiveOnPage(page: Page): readonly TheaterStage[] {
  return STAGE_BY_PAGE[page] ?? [];
}
