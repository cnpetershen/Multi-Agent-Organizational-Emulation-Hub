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

function sourceFiles(dir: string): string[] {
  const list: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) list.push(...sourceFiles(full));
    else if (/\.(css|ts|tsx)$/.test(entry)) list.push(full);
  }
  return list.sort();
}

const files = cssFiles(WEB_SRC);
const allSourceFiles = sourceFiles(WEB_SRC);
const stripComments = (source: string): string => source.replace(/\/\*[\s\S]*?\*\//g, '');
const read = (file: string): string => readFileSync(file, 'utf8');
const rel = (file: string): string => relative(WEB_SRC, file).split(sep).join('/');
const LITERAL_PALETTES = new Set(['tokens.css', 'roles.css']);

const channel = (value: number): number => {
  const v = value / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};
const luminance = (hex: string): number => {
  const channels = hex.replace('#', '').match(/../g);
  if (channels === null || channels.length !== 3) throw new Error(`not a 6-digit hex colour: ${hex}`);
  const [r, g, b] = channels.map((part) => channel(Number.parseInt(part, 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const tokenValue = (tokens: string, name: string): string => {
  const match = tokens.match(new RegExp(`${name}\\s*:\\s*([^;]+);`));
  if (match === null) throw new Error(`missing token ${name}`);
  return match[1].trim();
};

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
      '--green-fill-hover',
      '--green-fill-active',
      '--green-fill-ink',
      '--amber',
      '--red',
      '--blue',
      '--cyan-line',
      '--violet-line',
      '--edge',
      '--shadow-tint',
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

  it('keeps primary buttons above 4.5:1 in default, hover and pressed states', () => {
    const tokens = stripComments(read(join(WEB_SRC, 'tokens.css')));
    const ink = tokenValue(tokens, '--green-fill-ink');
    for (const name of ['--green-fill', '--green-fill-hover', '--green-fill-active']) {
      const ratio = contrast(tokenValue(tokens, name), ink);
      expect(ratio, `${name} on ${ink}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('defines every custom property referenced without a fallback', () => {
    const defined = new Set<string>();
    for (const file of allSourceFiles) {
      const source = stripComments(read(file));
      if (file.endsWith('.css')) {
        for (const match of source.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)) defined.add(match[1]);
      } else {
        // Runtime graph variables are set through inline style objects / setProperty calls.
        for (const match of source.matchAll(/['"](--[a-zA-Z0-9_-]+)['"]/g)) defined.add(match[1]);
      }
    }
    const missing = [...new Set(
      files.flatMap((file) =>
        [...stripComments(read(file)).matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)\s*(,?)/g)]
          .filter((match) => match[2] !== ',' && !defined.has(match[1]))
          .map((match) => `${rel(file)}: ${match[1]}`),
      ),
    )].sort();
    expect(missing).toEqual([]);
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
