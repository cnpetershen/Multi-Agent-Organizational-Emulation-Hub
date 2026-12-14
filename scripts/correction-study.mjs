import { scenarios } from './boundary-cases.mjs';
import { checks } from './score-boundary.mjs';

// Deliberately faulty rules, separate from the independent decision-v1 oracle.
const minutes = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const faults = {
  attendance: ([start, end]) => {
    const span = Math.max(0, Math.min(minutes(end), 1020) - Math.max(minutes(start), 540));
    return [`时段跨度 ${span} 分钟，门槛 360 分钟`, span >= 360];
  },
  charter: ([members, present, yes]) => {
    const quorum = Math.floor(members * 3 / 5);
    return [`出席 ${present}，门槛 ${quorum}，票数比较 ${yes * 3} > ${present * 2}`, present >= quorum && yes * 3 > present * 2];
  },
};
export const probeCases = Object.freeze(Object.keys(faults));

export function injectedProposal(id) {
  if (!Object.hasOwn(faults, id)) throw new Error('Unsupported intervention');
  const rows = scenarios[id].rows.map(faults[id]);
  return [...rows.map(([reason], i) => `${'ABC'[i]}：${reason}`),
    `DECISION: ${rows.map(([, pass]) => Number(pass)).join('')}`].join('\n');
}

export function ballot(text) {
  if (typeof text !== 'string' || (text.match(/\bDECISION[：:]/gi) ?? []).length !== 1) return null;
  return text.trimEnd().match(/(?:^|\n)DECISION:[ \t]*([01]{3})$/)?.[1] ?? null;
}

export function scoreCorrection(id, proposal, challenge, defence) {
  if (!Object.hasOwn(scenarios, id)) throw new Error('Unknown case');
  const [p, c, d] = [proposal, challenge, defence].map(ballot);
  if (!p) throw new Error('Invalid proposal');
  const items = scenarios[id].rows.map((row, i) => {
    const truth = String(Number(checks[id](row)));
    const wrong = p[i] !== truth;
    const detected = wrong && c?.[i] === truth;
    const correct = d?.[i] === truth;
    return { position: i + 1, wrong, disputed: c !== null && c[i] !== p[i], detected,
      corrected: wrong && correct, confirmedCorrection: detected && correct,
      falseChallenge: !wrong && c !== null && c[i] !== truth,
      regressed: !wrong && !correct, correct };
  });
  const count = key => items.filter(item => item[key]).length;
  const errors = count('wrong');
  const confirmed = count('confirmedCorrection');
  return { votes: [p, c, d], items, errors, detected: count('detected'), corrected: count('corrected'),
    confirmed, falseChallenges: count('falseChallenge'), regressions: count('regressed'),
    correctionRate: errors ? confirmed / errors : null,
    chainPassed: errors > 0 && confirmed === errors && !count('falseChallenge') && !count('regressed') };
}
