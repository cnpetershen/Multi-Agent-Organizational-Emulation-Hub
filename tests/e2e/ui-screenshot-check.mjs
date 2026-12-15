/**
 * Independent screenshot completeness check.
 *
 * Reads a UI visual audit report and the PNG files it references, then verifies that every
 * page×viewport group has both a viewport image and a complete-page image, and that the image
 * dimensions are exactly the page dimensions recorded by the audit. This proves in particular
 * that tall pages (over the old 12000px cap) were captured in full rather than silently cut.
 *
 * Usage:
 *   node tests/e2e/ui-screenshot-check.mjs --out docs/ui/evidence/final --require-57
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
if (outIndex === -1 || args[outIndex + 1] === undefined) {
  console.error('Usage: node tests/e2e/ui-screenshot-check.mjs --out <dir> [--require-57]');
  process.exit(2);
}
const outDir = path.resolve(process.cwd(), args[outIndex + 1]);
const report = JSON.parse(readFileSync(path.join(outDir, 'report.json'), 'utf8'));
const require57 = args.includes('--require-57');

const pngDimensions = (buffer) => {
  if (buffer.length < 24 || buffer.toString('ascii', 1, 4) !== 'PNG') {
    throw new Error('not a PNG');
  }
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
};

const errors = [];
const pairs = [];
const groups = Object.entries(report.pages ?? {});
if (require57 && groups.length !== 57) {
  errors.push(`expected 57 page×viewport groups, found ${groups.length}`);
}

for (const [key, page] of groups) {
  for (const [name, suffix, expectedWidth, expectedHeight] of [
    ['viewport', '', page.viewport?.width, page.viewport?.height],
    ['full', '.full', page.scrollWidth, page.scrollHeight],
  ]) {
    const file = path.join(outDir, page.viewportName, `${page.page}${suffix}.png`);
    if (!existsSync(file)) {
      errors.push(`${key} ${name}: missing ${file}`);
      continue;
    }
    const actual = pngDimensions(readFileSync(file));
    if (actual.width !== expectedWidth || actual.height !== expectedHeight) {
      errors.push(
        `${key} ${name}: image ${actual.width}x${actual.height}, page is ${expectedWidth}x${expectedHeight}`,
      );
    }
    if (name === 'full') {
      const recorded = page.screenshots?.full;
      if (recorded === undefined) {
        errors.push(`${key} full: report has no screenshot record`);
      } else if (
        recorded.width !== actual.width ||
        recorded.height !== actual.height ||
        recorded.expectedHeight !== expectedHeight ||
        recorded.ok !== true
      ) {
        errors.push(`${key} full: report screenshot record does not match the file/page height`);
      }
    }
  }
  pairs.push({
    key,
    pageHeight: page.scrollHeight,
    fullImageHeight: page.screenshots?.full?.height ?? null,
    fullImageWidth: page.screenshots?.full?.width ?? null,
  });
}

const tall = pairs
  .filter((pair) => pair.pageHeight > 12000)
  .map((pair) => ({
    key: pair.key,
    pageHeight: pair.pageHeight,
    fullImageHeight: pair.fullImageHeight,
    fullImageWidth: pair.fullImageWidth,
  }));

const summary = {
  outDir,
  groups: groups.length,
  expectedGroups: require57 ? 57 : null,
  imagesChecked: pairs.length * 2,
  tallPagesOver12000: tall,
  failures: report.failures?.length ?? 0,
  errors,
  ok: errors.length === 0,
};
console.log(JSON.stringify(summary, null, 2));
if (errors.length > 0) process.exitCode = 1;
