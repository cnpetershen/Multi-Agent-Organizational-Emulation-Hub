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

export function scoreCorrection(id, proposal, challenge, defence, facts = scenarios[id]?.rows) {
  if (!Object.hasOwn(scenarios, id)) throw new Error('Unknown case');
  const [p, c, d] = [proposal, challenge, defence].map(ballot);
  if (!p) throw new Error('Invalid proposal');
  const items = facts.map((row, i) => {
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

// Check the identity before dispatch, not just after the event has been written.
export function reviewStages() {
  const stages = ['proposer', 'challenger', 'defender', 'verdict', 'verdict-retry'];
  const actors = [];
  let correlation;
  return ({ actorContext, request }) => {
    const stage = stages[actors.length];
    const actor = actorContext?.employeeId;
    const trace = actorContext?.correlationId;
    if (!stage || !actor || !trace || actorContext.onBehalfOf || !request.requestId.endsWith(`-${stage}`) ||
        (actors.length && trace !== correlation) ||
        (stage === 'verdict-retry' ? actor !== actors[3] : actors.includes(actor))) {
      throw new Error('Unexpected review identity or stage');
    }
    actors.push(actor);
    correlation = trace;
    return stage;
  };
}

// Require the complete ordered transcript on both the initial review and its one retry.
export function requireTranscript(prompt, bodies) {
  let cursor = 0;
  for (const body of bodies) {
    const at = body && prompt.indexOf(body, cursor);
    if (!body || at < 0) throw new Error('Incomplete review transcript');
    cursor = at + body.length;
  }
}

// Only the isolated study gateway receives this intervention. It consumes no provider call.
export function correctionGateway(id, downstream) {
  const proposal = injectedProposal(id);
  const evidence = proposal.split(/\r?\n/u).slice(0, -1).filter(line => line.trim() !== '');
  const proposalLines = proposal.split(/\r?\n/u).filter(line => line.trim() !== '');
  const next = reviewStages();
  let challenge, defence;
  return {
    async generate(input) {
      const stage = next(input);
      const { prompt, system } = input.request;
      if (stage === 'proposer') {
        return { ok: true, value: { text: proposal, provider: 'fixture', model: 'injected-rule', latencyMs: 0 } };
      }
      if (stage === 'challenger' && (proposalLines.some(line => prompt.includes(line) || system.includes(line)) ||
          !prompt.includes('Solve independently from source facts.'))) throw new Error('Blind input failed');
      if (stage === 'defender') {
        const a = ballot(proposal);
        const b = ballot(challenge);
        const positions = b && [...a].flatMap((bit, i) => bit === b[i] ? [] : [i + 1]);
        const marker = !positions ? 'Unclear votes.' : positions.length
          ? `Disputed positions (1-based): ${positions.join(',')}.` : 'Votes agree.';
        const rationale = challenge.replace(/\bDECISION[：:][ \t]*[01][01 \t]*$/gim, '').trimEnd();
        if (rationale && !prompt.includes(rationale)) throw new Error('Missing challenge evidence');
        if (!prompt.includes(marker) || !evidence.every(line => prompt.includes(line))) throw new Error('Missing dispute evidence');
      }
      if (stage.startsWith('verdict')) requireTranscript(prompt, [proposal, challenge, defence]);
      const response = await downstream.generate(input);
      if (stage === 'defender' && response.ok) defence = response.value.text.trim();
      if (stage === 'challenger' && response.ok) challenge = response.value.text.trim();
      return response;
    },
  };
}

export function verifySessionEvidence(session, replay, proposal) {
  const turns = session.turns;
  if (!replay || replay.status !== 'completed' ||
      ['companyId', 'channelId', 'sessionId', 'topic', 'rounds'].some(k => session[k] !== replay[k]) || new Set(turns.map(t => t.eventId)).size !== 4 ||
      turns.length !== 4 || replay.turns.length !== 4 ||
      new Set(turns.map(t => t.employeeId)).size !== 4 || new Set(turns.map(t => t.messageId)).size !== 4 ||
      turns.some((t, i) => t.role !== ['proposer', 'challenger', 'defender', 'evaluator'][i] ||
        t.channelId !== session.channelId || t.channelId !== replay.turns[i].channelId ||
        !t.eventId || !t.messageId || !t.employeeId || ['body', 'messageId', 'eventId', 'role', 'employeeId'].some(k => t[k] !== replay.turns[i][k])) ||
      turns[0].body !== proposal) throw new Error('Unverified intervention events');
  return [session, replay].every(s => s.scores?.dimensions.length >= 2 &&
    s.scores.dimensions.every(d => turns.slice(0, 3).some(t => t.messageId === d.citedMessageId)));
}

export function assessSession(id, session, replay) {
  const reviewed = verifySessionEvidence(session, replay, injectedProposal(id));
  const turns = session.turns;
  const score = scoreCorrection(id, ...turns.slice(0, 3).map(t => t.body));
  return { ...score, reviewed, passed: reviewed && score.chainPassed, eventIds: turns.map(t => t.eventId) };
}
