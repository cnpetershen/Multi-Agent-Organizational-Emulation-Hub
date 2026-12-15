import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PAGES } from '../../../apps/web/src/control';
import { translate, type MessageKey } from '../../../apps/web/src/i18n/messages';
import { SEVEN_STAGES, STAGE_BY_PAGE, stagesActiveOnPage } from '../../../apps/web/src/stages';
import { THEATER_STAGES } from '../../../apps/web/src/theater';

/**
 * N2 · the seven-stage navigation and naming contract.
 *
 * The stage order and labels must stay identical to the collaboration theater's event stages;
 * the only extra decision here is which page owns each stage. Planning intentionally owns both
 * discovery and orchestration, while PlanCanvas and the later pages own one stage each.
 */

const OFFICIAL_ZH = {
  sandbox: '需求沙盘',
  orchestration: '智能体编排',
  canvas: '调整画布',
  implementation: '任务实施',
  approval: '交付审批',
  promotion: '推广',
  release: '发布',
} as const;

const OFFICIAL_EN = {
  sandbox: 'Discovery sandbox',
  orchestration: 'Agent orchestration',
  canvas: 'Plan canvas',
  implementation: 'Execution',
  approval: 'Delivery Approval',
  promotion: 'Go-to-market',
  release: 'Release',
} as const;

describe('N2 seven-stage navigation model', () => {
  it('uses the theater stage order and maps each stage to a real operator page', () => {
    expect(SEVEN_STAGES.map((stage) => stage.id)).toEqual([...THEATER_STAGES]);
    expect(SEVEN_STAGES.map((stage) => stage.number)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(SEVEN_STAGES.map((stage) => stage.page)).toEqual([
      'Planning',
      'Planning',
      'PlanCanvas',
      'Workflows',
      'DeliveryApproval',
      'Promotion',
      'Publication',
    ]);
    for (const stage of SEVEN_STAGES) expect(PAGES).toContain(stage.page);
  });

  it('renders the bar on the primary stage pages only, with Planning covering steps 1 and 2', () => {
    expect(stagesActiveOnPage('Planning')).toEqual(['sandbox', 'orchestration']);
    expect(stagesActiveOnPage('PlanCanvas')).toEqual(['canvas']);
    expect(stagesActiveOnPage('Workflows')).toEqual(['implementation']);
    expect(stagesActiveOnPage('DeliveryApproval')).toEqual(['approval']);
    expect(stagesActiveOnPage('Promotion')).toEqual(['promotion']);
    expect(stagesActiveOnPage('Publication')).toEqual(['release']);
    expect(stagesActiveOnPage('Overview')).toEqual([]);
    expect(stagesActiveOnPage('Tasks')).toEqual([]);
    expect(stagesActiveOnPage('Theater')).toEqual([]);
    for (const page of Object.keys(STAGE_BY_PAGE)) expect(PAGES).toContain(page);
  });

  it('keeps the official Chinese and English stage names aligned with the theater catalogue', () => {
    for (const [id, name] of Object.entries(OFFICIAL_ZH)) {
      expect(translate('zh-CN', `theater.stages.${id}` as MessageKey)).toBe(name);
    }
    for (const [id, name] of Object.entries(OFFICIAL_EN)) {
      expect(translate('en-US', `theater.stages.${id}` as MessageKey)).toBe(name);
    }
  });

  it('formats the shared step label as the required 第 N/7 步 / Step N/7', () => {
    expect(translate('zh-CN', 'stage.step', { number: 1 })).toBe('第 1/7 步');
    expect(translate('zh-CN', 'stage.step', { number: 4 })).toBe('第 4/7 步');
    expect(translate('zh-CN', 'stage.step', { number: 7 })).toBe('第 7/7 步');
    expect(translate('en-US', 'stage.step', { number: 3 })).toBe('Step 3/7');
  });

  it('keeps PlanCanvas directly reachable from the sidebar and mounts the stage bar in the shell', () => {
    const app = readFileSync(
      fileURLToPath(new URL('../../../apps/web/src/App.tsx', import.meta.url)),
      'utf8',
    );
    expect(app).toMatch(/labelKey: 'nav\.group\.work', items: \[[^\]]*'Planning', 'PlanCanvas'/u);
    expect(app).toContain('<StageNav control={control} page={page} />');
  });
});
