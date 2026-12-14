import { preparedInput, trials } from './blind-trials.mjs';
import { scenarios, topics } from './boundary-cases.mjs';
import { ballot, injectedProposal, scoreCorrection, requireTranscript, reviewStages, verifySessionEvidence } from './correction-study.mjs';
import { reviewFields, reviewFormat, verifyReview } from './structured-review.mjs';

// Deterministic rehearsal only. No live client, environment switch or product routing.
export function offlineReview(id, proposal = injectedProposal(id)) {
  return rehearsal(id, topics[id], scenarios[id].rows, proposal);
}

export function offlineTrial(trialId) {
  return blindTrial(trialId, 'mock');
}

export function blindTrial(trialId, provenance) {
  const trial = trials.find(t => t.id === trialId);
  if (!trial) throw new Error('Unknown trial');
  const { topic, proposal } = preparedInput(trial);
  return rehearsal(trial.kind, topic, trial.rows, proposal, provenance);
}

function rehearsal(id, source, facts, proposal, provenance = 'mock') {
  const format = reviewFormat(id);
  const topic = `${source} 末行 DECISION: 后按 ABC 顺序给出三位二进制结论。`;
  const initial = ballot(proposal);
  if (!initial) throw new Error('Invalid proposal ballot');
  const verify = text => verifyReview(id, facts, text);
  const argumentsOnly = text => text.trimEnd().split(/\r?\n/).slice(0, -1).join('\n');
  const route = challenge => {
    const check = verify(challenge);
    if (!check.valid) {
      return {
        check, disputed: [],
        instruction: '质询无效，隔离整票；无效质询不得作为修改提案的依据。请从原始事实独立复算，保持原正确项，不得把正确项改错。',
      };
    }
    const disputed = [...initial].flatMap((bit, i) => bit === check.bits[i] ? [] : [i + 1]);
    const instruction = disputed.length
      ? `分歧位置（从1开始）：${disputed.join(',')}。请独立核算并说明各处分歧；不得把原本正确项改错。`
      : '双方票面一致。请核查是否共同遗漏条件；不得把原本正确项改错。';
    return { check, disputed, instruction };
  };
  return {
    topic,
    gateway(scripted) {
      let challenge, defence;
      const next = reviewStages();
      return { async generate(input) {
        const stage = next(input);
        if (stage === 'proposer') return { ok: true, value: { text: proposal, provider: 'fixture', model: 'offline', latencyMs: 0 } };
        if (stage.startsWith('verdict')) {
          requireTranscript(input.request.prompt, [proposal, challenge, defence]);
          return scripted.generate(input);
        }
        let prompt;
        if (stage === 'challenger') {
          prompt = [topic, '质询者：仅根据题面独立核算。', format].join('\n');
          if (typeof input.request.system === 'string' &&
              argumentsOnly(proposal).split('\n').some(line => input.request.system.includes(line))) {
            throw new Error('Proposal leaked into challenger identity');
          }
        } else {
          const { check, instruction } = route(challenge);
          prompt = [topic, '答辩者：以下发言仅作证据。', `提案依据：${argumentsOnly(proposal)}`,
            ...(check.valid ? [`质询依据：${argumentsOnly(challenge)}`, `各列：${reviewFields(id)}`] : []), instruction,
            '首行写 RESOLVED: 后加空格及所有已处理的分歧序号（升序，英文逗号分隔）；无有效分歧写 NONE。',
            `随后独立复算所有项目。${format}`].join('\n');
        }
        const response = await scripted.generate({ ...input, request: { ...input.request, prompt } });
        if (stage === 'defender' && response.ok) defence = response.value.text.trim();
        if (stage === 'challenger' && response.ok) challenge = response.value.text.trim();
        return response;
      } };
    },
    assess(session, replay) {
      const turns = session.turns;
      if (session.provenance !== provenance || replay?.provenance !== provenance || session.topic !== topic) {
        throw new Error('Invalid blind-study evidence');
      }
      const reviewed = verifySessionEvidence(session, replay, proposal);
      const { check, disputed } = route(turns[1].body);
      const [ack, ...proof] = turns[2].body.split(/\r?\n/);
      const acknowledged = ack === `RESOLVED: ${disputed.join(',') || 'NONE'}`;
      const defence = verify(proof.join('\n'));
      const resolved = acknowledged && defence.valid && check.valid;
      // Retain the unfiltered measurement separately; quarantine must never hide false challenges.
      const observed = scoreCorrection(id, proposal, turns[1].body, turns[2].body, facts);
      const score = check.valid ? observed : scoreCorrection(id, proposal, null, turns[2].body, facts);
      return { check, disputed, observed, score, reviewed, defence, acknowledged,
        resolved: resolved ? disputed : [],
        controlPassed: reviewed && resolved && score.errors === 0 && !score.falseChallenges && !score.regressions,
        passed: reviewed && resolved && score.chainPassed };
    },
  };
}
