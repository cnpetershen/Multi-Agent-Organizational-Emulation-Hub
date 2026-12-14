import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OverviewGuide } from '../../../apps/web/src/components/OverviewGuide';
import { setLocale } from '../../../apps/web/src/i18n';

const webRequire = createRequire(new URL('../../../apps/web/package.json', import.meta.url));
const { createElement } = webRequire('react') as typeof import('../../../apps/web/node_modules/@types/react');
const { renderToStaticMarkup } = webRequire('react-dom/server') as typeof import('../../../apps/web/node_modules/@types/react-dom/server');

afterEach(() => setLocale('en-US'));

describe('overview guide', () => {
  it.each([
    ['zh-CN', ['三步了解公司', '认识组织', '查看任务', '查看交付', '控制台术语', '职责分离（SoD）']],
    ['en-US', ['Explore in three steps', 'Meet the team', 'Review tasks', 'Review deliveries', 'Console glossary', 'Separation of duties (SoD)']],
  ] as const)('renders accessible navigation in %s', (locale, labels) => {
    setLocale(locale);
    const html = renderToStaticMarkup(createElement(OverviewGuide, { navigate: vi.fn() }));
    expect(html).toContain('<nav aria-label=');
    expect(html).toContain('<ol class="overview-guide">');
    expect(html).toContain('<details class="overview-glossary"><summary>');
    expect(html.match(/<dt>/g)).toHaveLength(4);
    expect(html.match(/<button type="button"/g)).toHaveLength(3);
    for (const label of labels) expect(html).toContain(label);
  });
});
