/**
 * Negative self-test for the screenshot completeness checker.
 *
 * Copies a valid evidence directory and injects truncation, missing pages/images, duplicate
 * images and CRC corruption. The pristine evidence must pass; every injected failure must make
 * the checker exit non-zero with a relevant error. Mutations happen only in temporary copies.
 *
 * Usage:
 *   node tests/e2e/ui-screenshot-check-selftest.mjs --out docs/ui/evidence/final
 */
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';

const root = path.resolve(import.meta.dirname, '..', '..');
const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
if (outIndex === -1 || args[outIndex + 1] === undefined) {
  console.error('Usage: node tests/e2e/ui-screenshot-check-selftest.mjs --out <evidence-dir>');
  process.exit(2);
}
const sourceDir = path.resolve(process.cwd(), args[outIndex + 1]);
if (!existsSync(path.join(sourceDir, 'report.json'))) {
  console.error(`no report.json in ${sourceDir}`);
  process.exit(2);
}

const copyDirectory = (source, destination) => {
  mkdirSync(destination, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) copyDirectory(from, to);
    else copyFileSync(from, to);
  }
};

const checker = 'tests/e2e/ui-screenshot-check.mjs';
const runChecker = (dir) =>
  spawnSync(process.execPath, [checker, '--out', dir], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 300_000,
  });
const outputOf = (result) => `${result.stdout ?? ''}${result.stderr ?? ''}`;
let ok = true;

const pristine = runChecker(sourceDir);
const pristineOk = pristine.status === 0;
console.log(`[selftest] pristine evidence passes: ${pristineOk ? 'ok' : 'FAIL'} — status=${String(pristine.status)}`);
if (!pristineOk) {
  ok = false;
  console.log(outputOf(pristine).slice(0, 3000));
}

const cases = [
  {
    name: 'truncated PNG rejected',
    expect: /truncated|IEND|CRC|invalid|IDAT/i,
    mutate: (dir) => {
      const file = path.join(dir, 'tablet', 'Events.full.png');
      const buffer = readFileSync(file);
      writeFileSync(file, buffer.subarray(0, buffer.length - 16));
    },
  },
  {
    name: 'corrupt PNG chunk CRC rejected',
    expect: /CRC mismatch/i,
    mutate: (dir) => {
      const file = path.join(dir, 'desktop', 'Overview.full.png');
      const buffer = readFileSync(file);
      const idat = buffer.indexOf(Buffer.from('IDAT', 'ascii'));
      if (idat === -1) throw new Error('IDAT chunk not found in test image');
      buffer[idat + 4 + 8] ^= 0xff;
      writeFileSync(file, buffer);
    },
  },
  {
    name: 'missing page rejected',
    expect: /missing page|expected 57|page×viewport/i,
    mutate: (dir) => {
      const reportFile = path.join(dir, 'report.json');
      const report = JSON.parse(readFileSync(reportFile, 'utf8'));
      delete report.pages['phone/Agents'];
      writeFileSync(reportFile, JSON.stringify(report, null, 2));
      for (const suffix of ['', '.full']) {
        const file = path.join(dir, 'phone', `Agents${suffix}.png`);
        if (existsSync(file)) unlinkSync(file);
      }
    },
  },
  {
    name: 'missing image file rejected',
    expect: /missing .*Network/i,
    mutate: (dir) => {
      unlinkSync(path.join(dir, 'tablet', 'Network.full.png'));
    },
  },
  {
    name: 'duplicate image across pages rejected',
    expect: /identical image content/i,
    mutate: (dir) => {
      copyFileSync(path.join(dir, 'phone', 'Overview.png'), path.join(dir, 'phone', 'Agents.png'));
    },
  },
];

for (const testCase of cases) {
  const dir = mkdtempSync(path.join(tmpdir(), 'maoeh-shot-check-'));
  try {
    copyDirectory(sourceDir, dir);
    testCase.mutate(dir);
    const result = runChecker(dir);
    const text = outputOf(result);
    const passed = result.status !== 0 && testCase.expect.test(text);
    console.log(
      `[selftest] ${testCase.name}: ${passed ? 'ok' : 'FAIL'} — status=${String(result.status)}`,
    );
    if (!passed) {
      ok = false;
      console.log(text.slice(0, 3000));
    }
  } catch (error) {
    ok = false;
    console.log(
      `[selftest] ${testCase.name}: FAIL — mutation error: ${error instanceof Error ? error.message : String(error)}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (!ok) {
  process.exitCode = 1;
} else {
  console.log('[selftest] all screenshot checker negative cases were rejected');
}
