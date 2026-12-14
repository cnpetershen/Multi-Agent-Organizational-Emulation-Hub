// Independent offline second opinion: do not import the gateway validator or its decisions.
import { preparedInput, trials } from './blind-trials.mjs';

function reference(kind, row) {
  if (kind === 'charter') {
    const [n, p, y] = row;
    const minimumPresent = Math.ceil(n * 3 / 5);
    const minimumYes = Math.floor(p * 2 / 3) + 1;
    return [p * 5, n * 3, y * 3, p * 2, Number(p >= minimumPresent && y >= minimumYes)];
  }
  const [start, end] = row.map(t => t.split(':').reduce((v, s) => v * 60 + Number(s), 0));
  let am = 0, pm = 0;
  for (let m = start; m < end; m++) {
    if (540 <= m && m < 720) am++;
    if (780 <= m && m < 1020) pm++;
  }
  return [am, pm, am + pm, Number(am + pm >= 360)];
}

export function independentReview(id, challenge, defence) {
  const trial = trials.find(t => t.id === id);
  if (!trial) throw new Error('Unknown trial');
  const initial = preparedInput(trial).proposal.slice(-3);
  const rows = trial.rows.map(row => reference(trial.kind, row));
  const truth = rows.map(r => r.at(-1)).join('');
  const disputed = [...truth].flatMap((x, i) => x === initial[i] ? [] : [i + 1]);
  const proof = [...rows.map((r, i) => ['ABC'[i], ...r.slice(0, -1)].join(' ')), `DECISION: ${truth}`].join('\n');
  const normalize = text => typeof text === 'string' ? text.trimEnd().replaceAll('\r\n', '\n') : '';
  const validChallenge = normalize(challenge) === proof;
  const ack = validChallenge && disputed.length ? disputed.join(',') : 'NONE';
  const validDefence = normalize(defence) === `RESOLVED: ${ack}\n${proof}`;
  return { disputed, validChallenge, validDefence, jointEvidence: validChallenge && validDefence };
}
