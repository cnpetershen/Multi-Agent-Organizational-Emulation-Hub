import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { probeCases, scoreCorrection } from './correction-study.mjs';

const read = path => JSON.parse(readFileSync(new URL(`../docs/competition/${path}`, import.meta.url), 'utf8'));
const batches = ['decision-boundaries/before', 'decision-boundaries/after', 'candidate-audit/boundary',
  'candidate-audit/split-boundary', 'candidate-audit/blind-probe'];

export function replayHistory(votes = read('candidate-audit/correction/votes.json')) {
  const results = [];
  for (const batch of batches) {
    const runs = read(`${batch}/runs.json`).runs.filter(r => r.arm === 'maoeh' && probeCases.includes(r.caseId));
    const summary = { batch, runs: runs.length, unscorable: 0, errors: 0, detected: 0, confirmed: 0, falseChallenges: 0, regressions: 0 };
    for (const run of runs) {
      const matches = votes.filter(v => v.batch === batch && v.ref === run.evidenceRef);
      const row = matches[0];
      if (matches.length !== 1 || row.sha.length !== 3 || row.votes.length !== 3 ||
          row.sha.some((hash, i) => hash !== run.calls[i].sha256) ||
          row.votes.some(x => x !== null && !/^[01]{3}$/.test(x)) ||
          (row.votes[2] !== null && row.votes[2] !== run.bits)) throw new Error('Unmatched historical evidence');
      if (row.votes.includes(null)) { summary.unscorable++; continue; }
      const score = scoreCorrection(run.caseId, ...row.votes.map(bits => `DECISION: ${bits}`));
      for (const key of ['errors', 'detected', 'confirmed', 'falseChallenges', 'regressions']) summary[key] += score[key];
    }
    results.push({ ...summary, correctionRate: summary.errors ? summary.confirmed / summary.errors : null });
  }
  if (results.reduce((n, r) => n + r.runs, 0) !== votes.length) throw new Error('Unexpected extra evidence');
  return results;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(replayHistory(), null, 2));
}
