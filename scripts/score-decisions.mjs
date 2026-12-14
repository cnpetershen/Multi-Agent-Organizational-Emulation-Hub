import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Keep the answer key out of the generation process. One point per binary decision.
const answers = { release: '010', capacity: '101', review: '011' };
export function scoreDecision(caseId, bits) {
  if (!Object.hasOwn(answers, caseId)) throw new Error('Unknown case');
  if (bits === null) return 0;
  if (typeof bits !== 'string' || !/^[01]{3}$/.test(bits)) throw new Error('Invalid decision');
  return [...bits].filter((bit, i) => bit === answers[caseId][i]).length;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const study = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  for (const run of study.runs) {
    run.passedCriteria = run.status === 'completed' ? scoreDecision(run.caseId, run.bits) : null;
    run.totalCriteria = run.status === 'completed' ? 3 : null;
  }
  process.stdout.write(JSON.stringify(study, null, 2) + '\n');
}
