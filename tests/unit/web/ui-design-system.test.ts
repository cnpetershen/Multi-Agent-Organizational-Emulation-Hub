import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * UI design-system guard.
 *
 * The console is one dark product: page styles consume semantic tokens, the shell never styles
 * bare page elements, and breakpoints collapse to the shared phone/tablet/wide set. These tests
 * keep a future page from quietly reintroducing a second palette or a one-off breakpoint.
 */

const WEB_SRC = fileURLToPath(new URL('../../../apps/web/src', import.meta.url));

function cssFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) files.push(...cssFiles(full));
    else if (entry.endsWith('.css')) files.push(full);
  }
  return files.sort();
}

const files = cssFiles(WEB_SRC);
const stripComments = (source: string): string => source.replace(/\/\*[\s\S]*?\*\//g, '');
const read = (file: string): string => readFileSync(file, 'utf8');
const rel = (file: string): string => relative(WEB_SRC, file).split(sep).join('/');
const LITERAL_PALETTES = new Set(['tokens.css', 'roles.css']);

describe('UI design-system contract', () => {
  it('keeps colour literals in the token palette and the role identity palette only', () => {
    const offenders = files
      .filter((file) => !LITERAL_PALETTES.has(rel(file).split('/').at(-1) ?? ''))
      .flatMap((file) => {
        const matches = [
          ...stripComments(read(file)).matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g),
        ].map((match) => match[0]);
        return matches.length === 0 ? [] : [`${rel(file)}: ${matches.slice(0, 4).join(', ')}`];
      });
    expect(offenders).toEqual([]);
  });

  it('declares the root token block once, in tokens.css', () => {
    const withRoot = files.filter((file) => /:root\b/.test(stripComments(read(file))));
    expect(withRoot.map(rel)).toEqual(['tokens.css']);
  });

  it('exposes the semantic tokens pages and the shell rely on', () => {
    const tokens = stripComments(read(join(WEB_SRC, 'tokens.css')));
    for (const token of [
      '--canvas',
      '--surface',
      '--surface-subtle',
      '--surface-raised',
      '--border',
      '--border-strong',
      '--ink',
      '--ink-soft',
      '--muted',
      '--faint',
      '--green',
      '--green-soft',
      '--green-fill',
      '--green-fill-ink',
      '--amber',
      '--red',
      '--blue',
      '--paper-bg',
      '--preview-panel',
      '--radius-sm',
      '--radius-md',
      '--radius-lg',
      '--space-1',
      '--space-6',
      '--font-sans',
      '--font-mono',
      '--text-2xs',
      '--text-2xl',
      '--shadow-1',
      '--shadow-2',
    ]) {
      expect(tokens, `${token} should be declared in tokens.css`).toContain(`${token}:`);
    }
  });

  it('uses one breakpoint set across every stylesheet', () => {
    const breakpoints = new Set<string>();
    for (const file of files) {
      for (const match of stripComments(read(file)).matchAll(/@media\s*([^{]+)\{/g)) {
        const query = match[1].trim();
        for (const width of query.matchAll(/\((min|max)-width:\s*(\d+)px\)/g)) {
          breakpoints.add(`${width[1]}-width:${width[2]}px`);
        }
      }
    }
    expect([...breakpoints].sort()).toEqual([
      'max-width:1180px',
      'max-width:520px',
      'max-width:700px',
      'max-width:900px',
      'min-width:701px',
    ]);
  });

  it('keeps the single dark shell instead of a second override theme file', () => {
    expect(existsSync(join(WEB_SRC, 'theme.css'))).toBe(false);
  });

  it('does not leak shell chrome onto page elements', () => {
    const shell = stripComments(read(join(WEB_SRC, 'console.css')));
    // Bare element selectors here were the P0 overlap bug: a page `<header>` inherited the
    // topbar's fixed height and padding.
    expect(shell).not.toMatch(/(^|\n)\s*header\s*\{/);
    expect(shell).not.toMatch(/(^|\n)\s*aside\s*\{/);
    expect(shell).not.toMatch(/(^|\n)\s*pre\s*\{/);
    expect(shell).toMatch(/\.topbar\s*\{/);
  });
});
