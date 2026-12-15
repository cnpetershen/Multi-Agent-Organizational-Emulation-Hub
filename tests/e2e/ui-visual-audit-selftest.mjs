/**
 * Negative self-test for the UI visual audit.
 *
 * A visual audit is only useful if a broken page or an empty page selection makes it fail. This
 * runner deliberately injects a low-contrast line, horizontal overflow, overlapping text, a
 * one-pixel screenshot-height truncation, and broken filter/artifact interactions through the
 * audit's own `--fault` hooks, then additionally feeds it a nonexistent page name and an empty
 * `--only` selection. It asserts that every run exits non-zero and records the expected failure
 * categories. It does not modify the web application or the real evidence directories.
 *
 * Usage:
 *   node tests/e2e/ui-visual-audit-selftest.mjs
 *   node tests/e2e/ui-visual-audit-selftest.mjs --out docs/ui/evidence/round3/after/b4-negative-selftest
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';

const root = path.resolve(import.meta.dirname, '..', '..');
const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
const outDir =
  outIndex === -1
    ? mkdtempSync(path.join(tmpdir(), 'maoeh-ui-audit-selftest-'))
    : path.resolve(process.cwd(), args[outIndex + 1]);
const keepOutput = outIndex !== -1;
if (keepOutput) mkdirSync(outDir, { recursive: true });

const fault = 'contrast,overflow,overlap,height,filter,artifact';
const run = spawnSync(
  process.execPath,
  [
    'tests/e2e/ui-visual-audit.mjs',
    '--out',
    outDir,
    '--only=Overview',
    '--interactions',
    `--fault=${fault}`,
  ],
  {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 600_000,
  },
);
process.stdout.write(`${run.stdout ?? ''}${run.stderr ?? ''}`);

let report = null;
try {
  report = JSON.parse(readFileSync(path.join(outDir, 'report.json'), 'utf8'));
} catch (error) {
  console.error(`[selftest] could not read report.json: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}

if (report !== null) {
  const failures = Array.isArray(report.failures) ? report.failures : [];
  const failedTypes = new Set(failures.map((item) => item.type));
  const failedInteractions = new Set(
    (Array.isArray(report.interactions) ? report.interactions : [])
      .filter((item) => item.ok === false)
      .map((item) => item.name),
  );
  const checks = [
    ['audit exits non-zero on injected failures', run.status !== 0, `status=${String(run.status)}`],
    ['contrast failure captured', failedTypes.has('contrast'), ''],
    ['horizontal overflow captured', failedTypes.has('horizontal-overflow'), ''],
    ['text overlap captured', failedTypes.has('overlap'), ''],
    ['screenshot height mismatch captured', failedTypes.has('screenshot-size'), ''],
    [
      'deliverables filter interaction failure captured',
      failedInteractions.has('deliverables filter switches and restores'),
      '',
    ],
    [
      'delivery approval artifact interaction failure captured',
      failedInteractions.has('delivery approval target evidence switches and restores'),
      '',
    ],
  ];
  let ok = true;
  for (const [name, passed, detail] of checks) {
    console.log(`[selftest] ${name}: ${passed ? 'ok' : 'FAIL'}${detail === '' ? '' : ` — ${detail}`}`);
    if (!passed) ok = false;
  }
  if (!ok) {
    console.error('[selftest] injected failures were not fully detected');
    console.error(JSON.stringify(failures, null, 2));
    process.exitCode = 1;
  } else {
    console.log('[selftest] all injected failures were detected and propagated to the exit code');
  }
} else {
  process.exitCode = 1;
}

// Page selection must also fail closed: a typo or an empty selection checks zero pages and must
// not be reported as a complete acceptance run.
let selectionOk = true;
for (const [name, onlyArg, expectedType] of [
  ['unknown page name rejected', '--only=NoSuchPage', 'unknown-page'],
  ['empty page selection rejected', '--only=', 'page-set'],
]) {
  const selectionDir = mkdtempSync(path.join(tmpdir(), 'maoeh-ui-audit-selection-'));
  const selectionRun = spawnSync(
    process.execPath,
    ['tests/e2e/ui-visual-audit.mjs', '--out', selectionDir, onlyArg],
    {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 60_000,
    },
  );
  process.stdout.write(`${selectionRun.stdout ?? ''}${selectionRun.stderr ?? ''}`);
  let selectionReport = null;
  try {
    selectionReport = JSON.parse(readFileSync(path.join(selectionDir, 'report.json'), 'utf8'));
  } catch {
    /* handled by the check below */
  }
  const failures = Array.isArray(selectionReport?.failures) ? selectionReport.failures : [];
  const passed =
    selectionRun.status !== 0 &&
    selectionReport !== null &&
    selectionReport.screenshotSummary?.complete === false &&
    Object.keys(selectionReport.pages ?? {}).length === 0 &&
    failures.some((item) => item.type === expectedType);
  console.log(
    `[selftest] ${name}: ${passed ? 'ok' : 'FAIL'} — status=${String(selectionRun.status)}, failureTypes=${[...new Set(failures.map((item) => item.type))].join(',') || 'none'}`,
  );
  if (!passed) {
    selectionOk = false;
    process.exitCode = 1;
  }
  try {
    rmSync(selectionDir, { recursive: true, force: true });
  } catch {
    /* best effort */
  }
}
if (selectionOk) console.log('[selftest] zero-page and unknown-page selections both fail closed');

if (!keepOutput) {
  try {
    rmSync(outDir, { recursive: true, force: true });
  } catch {
    /* best effort */
  }
}
