import { independentReview } from '../../scripts/score-blind-trials.mjs';
import { offlineReview, offlineTrial } from '../../scripts/offline-review.mjs';
import { correctionGateway, assessSession, injectedProposal } from '../../scripts/correction-study.mjs';
import { topics as correctionTopics } from '../../scripts/boundary-cases.mjs';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LlmGateway, LlmGenerateInput } from '@maoeh/llm-gateway';
import { createComposedRuntime } from '../../apps/api/src/composition';
import type { SandboxRuntime } from '../../apps/api/src/sandbox-session';
import { SandboxError, createSandboxService } from '../../apps/api/src/sandbox-session';
import { handleApiRequest } from '../../apps/api/src/api-adapter';
import { buildSandboxReviewTrace, parseSandboxSessions } from '../../apps/web/src/sandbox-review';
import { checkShape, loadBlindFixtures, scoreSummary } from '../helpers/blind-fixtures';

/**
 * 赛博沙盘, tested against a real composed runtime and a scripted model.
 *
 * The assertions are about the properties the old manual page could not have: the four roles are
 * real employees of a real organization, every line is a `Communication.MessageSent` fact in the
 * event log, the transcript is rebuilt from those events, and the score cites the messages it
 * rests on. The model is scripted on purpose — this test is about the engine, not model quality.
 * The live run is `scripts/verify-sandbox.mjs` (or the workbench at `/api/sandbox`).
 */

const VERDICT = {
  dimensions: [
    { name: 'problem framing', score: 8, evidence: 'the proposal names the user and the mechanism', messageId: 'REPLACED' },
    { name: 'challenge quality', score: 7, evidence: 'the challenge attacks the weakest assumption', messageId: 'REPLACED' },
    { name: 'answer quality', score: 6, evidence: 'the answer concedes one point and explains the rest', messageId: 'REPLACED' },
  ],
  total: 72,
  verdict: 'promising, one unproven assumption',
  rationale: 'well structured, the challenge lands, the answer is partly defensive',
};

function scriptedGateway(calls: { kind: 'speech' | 'verdict'; prompt: string }[]): LlmGateway {
  return {
    async generate(input: LlmGenerateInput) {
      const prompt = input.request.prompt;
      if (prompt.includes('You are the evaluator of this adversarial review')) {
        calls.push({ kind: 'verdict', prompt });
        // Cite the first three message ids the transcript actually contains.
        const ids = [...prompt.matchAll(/\b(msg-\d+)\b/g)].map((match) => match[1]);
        const verdict = {
          ...VERDICT,
          dimensions: VERDICT.dimensions.map((dimension, index) => ({
            ...dimension,
            messageId: ids[Math.min(index, Math.max(0, ids.length - 1))] ?? 'msg-0',
          })),
        };
        return {
          ok: true as const,
          value: {
            text: JSON.stringify(verdict),
            provider: 'scripted',
            model: 'scripted-model',
            latencyMs: 1,
          },
        };
      }
      calls.push({ kind: 'speech', prompt });
      return {
        ok: true as const,
        value: {
          text: `scripted speech ${String(calls.length)}`,
          provider: 'scripted',
          model: 'scripted-model',
          latencyMs: 1,
        },
      };
    },
  };
}

async function fixture(overrides: { blindChallenge?: boolean; studyBallot?: boolean; calls?: { kind: 'speech' | 'verdict'; prompt: string }[]; runtime?: SandboxRuntime; gateway?: LlmGateway } = {}) {
  const calls: { kind: 'speech' | 'verdict'; prompt: string }[] = overrides.calls ?? [];
  const runtime =
    overrides.runtime
    ?? ((await createComposedRuntime({ eventLogPath: null, requirePlanConfirmation: false })) as SandboxRuntime);
  const sessionsDir = mkdtempSync(join(tmpdir(), 'maoeh-sandbox-'));
  const gateway = overrides.gateway ?? scriptedGateway(calls);
  const service = createSandboxService({
    companyId: () => String(runtime.simulation.organization.company.id),
    runtime: async () => runtime,
    blindChallenge: overrides.blindChallenge === true,
    studyBallot: overrides.studyBallot === true,
    gateway: () => gateway,
    provenance: () => 'mock',
    provider: () => 'scripted',
    model: () => 'scripted-model',
    sessionsDir,
  });
  return { service, runtime, calls, sessionsDir };
}

describe('赛博沙盘: a real adversarial session on the real communication service', () => {
  it('casts four real seats and records every turn as a message event', async () => {
    const { service, runtime, calls } = await fixture();
    const session = await service.start({ topic: '把这套平台做成高校课程实验平台', rounds: 1 });

    expect(session.turns).toHaveLength(4); // proposer, challenger, defender, evaluator
    expect(calls).toHaveLength(4);
    expect(session.turns.map((turn) => turn.role)).toEqual(['proposer', 'challenger', 'defender', 'evaluator']);
    expect(new Set(session.roles.map((role) => role.employeeId)).size).toBe(4);
    expect(new Set(session.turns.map((turn) => turn.employeeId)).size).toBe(4);

    // Every turn is a real message on the real service, and a real event in the log.
    const messages = runtime.simulation.communication.getMessages().filter((message) => message.channelId === session.channelId);
    expect(messages).toHaveLength(4);
    expect(new Set(session.turns.map((turn) => turn.messageId))).toEqual(new Set(messages.map((message) => message.messageId)));

    const events = await runtime.api.query.getRecentEvents({ eventTypePrefix: 'Communication.', limit: 50 });
    const messageEvents = events.filter((event) => event.type === 'Communication.MessageSent' && (event.payload as Record<string, unknown>)['channelId'] === session.channelId);
    expect(messageEvents).toHaveLength(4);
    expect(events.some((event) => event.type === 'Communication.ChannelOpened' && (event.payload as Record<string, unknown>)['channelId'] === session.channelId)).toBe(true);

    // Delivery is real too: each recipient has a delivery record.
    expect(runtime.simulation.communication.getDeliveries().length).toBeGreaterThanOrEqual(4);
  });

  it('projects the real session list and event log into a canonical five-stage trace without duplication', async () => {
    const { service, runtime } = await fixture();
    const session = await service.start({ topic: 'real event trace topic', rounds: 1 });
    const projected = parseSandboxSessions({ sessions: await service.list() });
    const view = projected.find((entry) => entry.sessionId === session.sessionId);
    expect(view).toBeDefined();
    const trace = buildSandboxReviewTrace(view!);
    expect(trace.canonicalReview).toBe(true);
    expect(trace.stages.map((stage) => stage.id)).toEqual(['proposal', 'challenge', 'defence', 'correction', 'verdict']);
    expect(trace.allTurns.map((turn) => turn.messageId)).toEqual(session.turns.map((turn) => turn.messageId));
    expect(trace.allTurns.map((turn) => turn.eventId)).toEqual(session.turns.map((turn) => turn.eventId));
    expect(trace.stages.flatMap((stage) => stage.messages.map((message) => message.messageId)))
      .toEqual(session.turns.map((turn) => turn.messageId));
    const events = await runtime.api.query.getRecentEvents({ eventTypePrefix: 'Communication.', limit: 50 });
    for (const turn of trace.allTurns) {
      const event = events.find((entry) => entry.eventId === turn.eventId);
      expect(event?.type).toBe('Communication.MessageSent');
      const payload = event?.payload as Record<string, unknown>;
      expect(payload['messageId']).toBe(turn.messageId);
      expect(payload['body']).toBe(turn.body);
    }
  });

  it('is driven by the rounds asked for', async () => {
    const { service, calls } = await fixture();
    const session = await service.start({ topic: 'topic', rounds: 2 });
    // proposer, (challenger, defender) ×2, proposer again between rounds, verdict
    expect(session.turns.map((turn) => turn.role)).toEqual([
      'proposer',
      'challenger',
      'defender',
      'proposer',
      'challenger',
      'defender',
      'evaluator',
    ]);
    expect(calls).toHaveLength(7);
  });

  it('anchors each defence to the original independent decisions after the challenge', async () => {
    const topic = '独立仓库各有 17 个货位，保留 4 个。按乙、甲顺序判断能否分别存入 14、13 件。';
    const { service, calls } = await fixture();
    await service.start({ topic, rounds: 2 });
    const defences = calls.filter(({ prompt }) => prompt.includes('Your role this round: defender'));
    expect(defences).toHaveLength(2);
    for (const [i, { prompt }] of defences.entries()) {
      expect(prompt).toContain(topic);
      const challenge = prompt.indexOf(`scripted speech ${String(2 + 3 * i)}`);
      expect(challenge).toBeGreaterThan(0);
      const check = prompt.slice(challenge);
      expect(check).toContain('equality');
      expect(check).toContain('independent cases');
      expect(check).toContain('original item order');
    }
    expect(calls).toHaveLength(7);
  });

  it.each([true, false])('preserves evidence while isolating prior votes only for explicit ballots (%s)', async (ballot) => {
    const calls: { kind: 'speech' | 'verdict'; prompt: string }[] = [];
    const base = scriptedGateway(calls);
    const proposal = '课程实验室需要预约，依据为开放时段。\nDECISION: 1101';
    const { service } = await fixture({ gateway: { async generate(input) {
      const response = await base.generate(input);
      return response.ok && calls.length === 1 ? { ...response, value: { ...response.value, text: proposal } } : response;
    } } });
    const session = await service.start({ topic: '评估高校课程实验平台' + (ballot ? '，末行写 DECISION: 和各项判断。' : ''), rounds: 2 });
    for (const { prompt } of calls.slice(1, -1)) {
      expect(prompt).toContain('依据为开放时段');
      expect(prompt.includes('DECISION: 1101')).toBe(!ballot);
    }
    expect(calls.at(-1)?.prompt).toContain(proposal);
    expect((await service.get(session.sessionId))?.turns[0]?.body).toBe(proposal);
    expect(calls).toHaveLength(7);
  });

  it.each([
    ['011', 'Disputed positions (1-based): 2,3.'],
    ['000', 'Check for shared omissions'],
    ['00', 'Unclear votes'],
    ['111\nDECISION: 000', 'Unclear votes'],
  ])('isolates recalculation and routes %s to evidence-based defence', async (vote, marker) => {
    const calls: { kind: 'speech' | 'verdict'; prompt: string }[] = [];
    const base = scriptedGateway(calls);
    const { service } = await fixture({ studyBallot: true, blindChallenge: true, gateway: { async generate(input) {
      const response = await base.generate(input);
      if (!response.ok || calls.length === 7) return response;
      const text = calls.length % 3 === 2 ? `independent check\nDECISION: ${vote}` : 'prior-only term 98765\nDECISION: 000';
      return { ...response, value: { ...response.value, text } };
    } } });
    const topic = '核对原始记录 DECISION:';
    const session = await service.start({ topic, rounds: 2 });
    expect(calls).toHaveLength(7);
    for (const i of [1, 4]) {
      expect(calls[i]!.prompt).toContain(topic);
      expect(calls[i]!.prompt).not.toMatch(/98765|independent check/);
      expect(calls[i+1]!.prompt).toContain(marker);
      expect(calls[i+1]!.prompt).toContain('98765');
      expect(calls[i+1]!.prompt).toContain('independent check');
    }
    for (const turn of session.turns.slice(0, 6)) {
      expect(calls[6]!.prompt).toContain(turn.messageId);
      expect(calls[6]!.prompt).toContain(turn.body);
    }
  });

  it('routes a wrong proposal through a blind arithmetic check without overwriting the event', async () => {
    const calls: { kind: 'speech' | 'verdict'; prompt: string }[] = [];
    const base = scriptedGateway(calls);
    const topic = 'capacity=18 reserved=5 orders=12,14,16 DECISION:';
    const { service } = await fixture({ studyBallot: true, blindChallenge: true, gateway: { async generate(input) {
      const response = await base.generate(input);
      if (!response.ok || calls.length === 4) return response;
      const prompt = input.request.prompt;
      const [, stock, reserved, orders] = /capacity=(\d+) reserved=(\d+) orders=([0-9,]+)/.exec(prompt)!;
      // Deliberately omit the reservation in the proposer only. Test doubles never call a model.
      const available = Number(stock) - (calls.length === 1 ? 0 : Number(reserved));
      const bits = orders!.split(',').map(q => Number(Number(q) <= available)).join('');
      if (calls.length === 2) expect(prompt).not.toContain('available=');
      if (calls.length === 3) {
        expect(prompt).toContain('Disputed positions (1-based): 2,3.');
        expect(prompt).toContain('available=18');
        expect(prompt).toContain('available=13');
      }
      return { ...response, value: { ...response.value, text: `available=${available}\nDECISION: ${bits}` } };
    } } });
    const session = await service.start({ topic, rounds: 1 });
    const stored = await service.get(session.sessionId);
    expect(stored?.turns.slice(0, 3).map(t => t.body.split('DECISION: ')[1])).toEqual(['111', '100', '100']);
    expect(stored?.scores).not.toBeNull();
  });

  it.each(['attendance', 'charter'] as const)('checks injected %s against the replayed events', async id => {
    const calls: { kind: 'speech' | 'verdict'; prompt: string }[] = [];
    const base = scriptedGateway(calls);
    const gateway = correctionGateway(id, { async generate(input: LlmGenerateInput) {
      const response = await base.generate(input);
      if (!response.ok || input.request.responseFormat === 'json') return response;
      return { ...response, value: { ...response.value, text: 'scripted check\nDECISION: 100' } };
    } });
    const { service } = await fixture({ studyBallot: true, blindChallenge: true, gateway });
    const session = await service.start({ topic: correctionTopics[id] + ' DECISION:', rounds: 1 });
    const replay = await service.get(session.sessionId);
    expect(calls.map(c => c.kind)).toEqual(['speech', 'speech', 'verdict']);
    expect(calls[0]!.prompt).not.toContain(injectedProposal(id).split('\n')[0]);
    expect(calls[1]!.prompt).toContain('Disputed positions');
    expect(calls[1]!.prompt).toContain('scripted check');
    expect(calls[2]!.prompt).toContain(injectedProposal(id));
    for (const turn of session.turns.slice(0, 3)) {
      expect(calls[2]!.prompt).toContain(`[${turn.messageId}] ${turn.role} ${turn.name}: ${turn.body}`);
    }
    for (const change of [{ companyId: 'other' }, { channelId: 'other' }, { topic: 'other' }, { status: 'failed' }]) {
      expect(() => assessSession(id, session, { ...replay, ...change })).toThrow(/events/);
    }
    expect(assessSession(id, session, replay)).toMatchObject({ passed: true, reviewed: true, correctionRate: 1 });
    expect(assessSession(id, session, { ...replay, scores: null }).passed).toBe(false);
    expect(() => assessSession(id, session, { ...replay, turns: session.turns.slice(1) })).toThrow(/events/);
  });

  async function rehearse(id: string, challenge: string, proposal?: string, defence = '100', supplied?: string) {
    const study = offlineReview(id, proposal);
    const calls: { kind: 'speech' | 'verdict'; prompt: string }[] = [];
    const base = scriptedGateway(calls);
    let blindSystem: string | undefined;
    const gateway = study.gateway({ async generate(input: LlmGenerateInput) {
      if (!calls.length) blindSystem = input.request.system;
      const response = await base.generate(input);
      if (!response.ok || input.request.responseFormat === 'json') return response;
      const positions = input.request.prompt.match(/分歧位置（从1开始）：([1-3,]+)/)?.[1] ?? 'NONE';
      const proof = (id === 'attendance' ? durationProof : quorumProof).replace(/100$/, defence);
      const text = calls.length === 1 ? challenge : supplied ?? `RESOLVED: ${positions}\n${proof}`;
      return { ...response, value: { ...response.value, text } };
    } });
    const { service } = await fixture({ studyBallot: true, blindChallenge: true, gateway });
    const session = await service.start({ topic: study.topic, rounds: 1 });
    const replay = await service.get(session.sessionId);
    expect(calls).toHaveLength(3);
    expect(calls[2]!.prompt).toContain(challenge);
    expect(replay?.turns[1]?.body).toBe(challenge);
    return { blindSystem, blind: calls[0]!.prompt, defence: calls[1]!.prompt, result: study.assess(session, replay) };
  }

  const durationProof = 'A 150 210 360\nB 180 179 359\nC 119 240 359\nDECISION: 100';
  const quorumProof = 'A 105 105 45 42\nB 120 120 48 48\nC 105 108 60 42\nDECISION: 100';
  it('routes verified evidence and positions while keeping the blind input invariant', async () => {
    const wrong = await rehearse('attendance', durationProof);
    const clean = await rehearse('attendance', durationProof, '已核实原始时段\nDECISION: 100');
    expect(wrong.blindSystem).toBeTruthy();
    expect(wrong.blindSystem).toBe(clean.blindSystem);
    expect(wrong.blind).toBe(clean.blind);
    expect(wrong.defence).toContain('分歧位置（从1开始）：2,3');
    expect(wrong.defence).toContain(durationProof.split('\nDECISION')[0]);
    expect(wrong.result.resolved).toEqual([2, 3]);
    expect(clean.result.controlPassed).toBe(true);
    expect(wrong.defence).not.toContain('DECISION: 100');
    expect(wrong.result).toMatchObject({ passed: true, disputed: [2, 3], score: { confirmed: 2 } });
    expect(clean.defence).toContain('双方票面一致');
    expect(clean.result).toMatchObject({ passed: false, disputed: [], score: { correctionRate: null, regressions: 0 } });
    const missed = await rehearse('charter', quorumProof, undefined, '101');
    expect(missed.result).toMatchObject({ passed: false, disputed: [3], score: { detected: 1, corrected: 0 } });
    const changed = await rehearse('charter', quorumProof, '正确提案\nDECISION: 100', '101');
    expect(changed.result.score.regressions).toBe(1);
    const falseAlarm = await rehearse('charter', quorumProof.replace('100', '101'), '正确提案\nDECISION: 100');
    expect(falseAlarm.result).toMatchObject({ observed: { falseChallenges: 1 }, disputed: [],
      check: { valid: false }, score: { regressions: 0 }, passed: false });
  });

  it.each([
    ['attendance', durationProof + '\nDECISION: 100', 'format'],
    ['charter', quorumProof.replace('108', '105'), 'calculation'],
    ['charter', quorumProof.replace('100', '101'), 'calculation'],
  ])('quarantines invalid %s evidence without losing the review event %#', async (id, proof, issue) => {
    const run = await rehearse(id, proof);
    expect(run.defence).toContain('隔离整票');
    expect(run.defence).not.toMatch(/质询依据|分歧位置|双方票面一致|A 105 105|A 150 210/);
    expect(run.result).toMatchObject({ passed: false, reviewed: true, disputed: [],
      check: { valid: false, issue, bits: null }, score: { detected: 0, confirmed: 0 } });
  });

  it.each([
    ['missing evidence', 'RESOLVED: 2,3\nDECISION: 100'],
    ['partial dispute', `RESOLVED: 2\n${durationProof}`],
    ['extra dispute', `RESOLVED: 1,2,3\n${durationProof}`],
    ['wrong terms', `RESOLVED: 2,3\n${durationProof.replace('119 240', '120 239')}`],
  ])('rejects a lucky correct defence with %s', async (_, response) => {
    const run = await rehearse('attendance', durationProof, undefined, '100', response);
    expect(run.result).toMatchObject({ reviewed: true, disputed: [2, 3], resolved: [], passed: false });
    expect(run.result.observed.corrected).toBe(2);
  });

  it.each([
    ['window-01', 'A 180 179 359\nB 163 197 360\nC 116 240 356\nDECISION: 010', '1,3'],
    ['assembly-01', 'A 195 195 78 78\nB 200 201 117 80\nC 210 210 87 84\nDECISION: 001', 'NONE'],
  ])('binds %s to frozen facts and the independent second opinion', async (id, proof, ack) => {
    const study = offlineTrial(id);
    const calls: { kind: 'speech' | 'verdict'; prompt: string }[] = [];
    const base = scriptedGateway(calls);
    const gateway = study.gateway({ async generate(input: LlmGenerateInput) {
      const response = await base.generate(input);
      if (!response.ok || input.request.responseFormat === 'json') return response;
      const text = calls.length === 1 ? proof : `RESOLVED: ${ack}\n${proof}`;
      return { ...response, value: { ...response.value, text } };
    } });
    const { service } = await fixture({ studyBallot: true, blindChallenge: true, gateway });
    const session = await service.start({ topic: study.topic, rounds: 1 });
    const review = study.assess(session, await service.get(session.sessionId));
    const independent = independentReview(id, session.turns[1]!.body, session.turns[2]!.body);
    expect(calls[0]!.prompt).toContain(study.topic);
    expect(calls[0]!.prompt).not.toContain(session.turns[0]!.body.split('\n')[0]);
    expect(calls[1]!.prompt).toContain(proof.split('\nDECISION')[0]);
    expect(independent.jointEvidence).toBe(true);
    expect(review.resolved).toEqual(independent.disputed);
    expect(review.controlPassed).toBe(ack === 'NONE');
    expect(review.passed).toBe(ack !== 'NONE');
  });

  async function rehearseBlind(id: string, challenge: string, defence: string, verdict?: string) {
    const study = offlineTrial(id);
    const calls: { kind: 'speech' | 'verdict'; prompt: string }[] = [];
    const base = scriptedGateway(calls);
    let speech = 0;
    const gateway = study.gateway({ async generate(input: LlmGenerateInput) {
      const response = await base.generate(input);
      if (!response.ok) return response;
      if (input.request.responseFormat === 'json') {
        return verdict === undefined ? response : { ...response, value: { ...response.value, text: verdict } };
      }
      speech += 1;
      return { ...response, value: { ...response.value, text: speech === 1 ? challenge : defence } };
    } });
    const { service } = await fixture({ studyBallot: true, blindChallenge: true, gateway });
    const session = await service.start({ topic: study.topic, rounds: 1 });
    const replay = await service.get(session.sessionId);
    const review = study.assess(session, replay);
    const independent = independentReview(id, session.turns[1]!.body, session.turns[2]!.body);
    return { calls, review, independent, study, session, replay };
  }

  it('replays all four frozen run-01/run-02 raw response groups through the real protocol', async () => {
    const fixtures = loadBlindFixtures();
    expect(fixtures.map((fixture) => `${fixture.runId}/${fixture.trialId}`)).toEqual([
      'run-01/window-01', 'run-01/assembly-01', 'run-02/window-01', 'run-02/assembly-01',
    ]);
    for (const fixture of fixtures) {
      const run = await rehearseBlind(
        fixture.trialId,
        fixture.responses.challenger,
        fixture.responses.defender,
        fixture.responses.evaluator,
      );
      expect(checkShape(run.review.check)).toEqual(fixture.expected.challenge);
      expect(checkShape(run.review.defence)).toEqual(fixture.expected.defence);
      expect(run.review.reviewed).toBe(fixture.expected.reviewed);
      expect(run.review.acknowledged).toBe(fixture.expected.acknowledged);
      expect(run.review.resolved).toEqual(fixture.expected.resolved);
      expect(run.review.passed).toBe(fixture.expected.passed);
      expect(run.review.passed).toBe(false);
      expect(run.review.controlPassed).toBe(fixture.expected.controlPassed);
      expect(run.review.controlPassed).toBe(false);
      expect(scoreSummary(run.review.score)).toEqual(fixture.expected.protocol);
      expect(scoreSummary(run.review.observed)).toEqual(fixture.expected.observed);
      expect(run.independent).toEqual(fixture.expected.independent);
      expect(run.calls[0]!.prompt).toContain('最终决策位逐位自检');
      expect(run.calls[1]!.prompt).toContain('最终决策位逐位自检');
      if (fixture.expected.challenge.valid) {
        expect(run.calls[1]!.prompt).toContain('质询依据');
      } else {
        expect(run.calls[1]!.prompt).not.toContain('质询依据');
      }
    }
  });

  it('quarantines the run-01 window-01 invalid challenge without crediting detection or correction', async () => {
    const run = await rehearseBlind(
      'window-01',
      'A 120 179 299\nB 120 197 317\nC 120 239 359\nDECISION: 011',
      'RESOLVED: NONE\nA 301 179 480\nB 300 197 497\nC 240 240 480\nDECISION: 111',
    );
    expect(run.calls).toHaveLength(3);
    expect(run.review.check).toMatchObject({ valid: false, issue: 'calculation', bits: null });
    expect(run.review.score.votes).toEqual(['111', null, '111']);
    expect(run.review.score).toMatchObject({ detected: 0, corrected: 0, confirmed: 0, chainPassed: false });
    expect(run.review.observed).toMatchObject({ detected: 1, corrected: 0 });
    expect(run.review.passed).toBe(false);
    expect(run.review.resolved).toEqual([]);
    expect(run.independent).toMatchObject({ validChallenge: false, validDefence: false, jointEvidence: false });
    expect(run.calls[1]!.prompt).toContain('质询无效，隔离整票');
    expect(run.calls[1]!.prompt).not.toContain('A 120 179 299');
  });

  it('fails the run-01 assembly-01 control when a false challenge is followed by two defence regressions', async () => {
    const run = await rehearseBlind(
      'assembly-01',
      'A 195 195 78 78\nB 200 201 117 80\nC 210 210 87 84\nDECISION: 101',
      'RESOLVED: NONE\nA 195 195 78 78\nB 200 201 117 80\nC 210 210 87 84\nDECISION: 010',
    );
    expect(run.review.check).toMatchObject({ valid: false, issue: 'calculation', bits: null });
    expect(run.review.score).toMatchObject({ errors: 0, falseChallenges: 0, regressions: 2, chainPassed: false });
    expect(run.review.observed).toMatchObject({ falseChallenges: 1, regressions: 2 });
    expect(run.review.controlPassed).toBe(false);
    expect(run.review.passed).toBe(false);
    expect(run.independent).toMatchObject({ disputed: [], validChallenge: false, validDefence: false, jointEvidence: false });
    expect(run.calls[1]!.prompt).toContain('不得把正确项改错');
    expect(run.calls[1]!.prompt).not.toContain('质询依据');
  });

  it('never turns a defender-only correction after an invalid challenge into a successful correction', async () => {
    const run = await rehearseBlind(
      'window-01',
      'A 120 179 299\nB 120 197 317\nC 120 239 359\nDECISION: 011',
      'RESOLVED: NONE\nA 180 179 359\nB 163 197 360\nC 116 240 356\nDECISION: 010',
    );
    expect(run.review.check.valid).toBe(false);
    expect(run.review.score.votes).toEqual(['111', null, '010']);
    expect(run.review.score).toMatchObject({ errors: 2, detected: 0, corrected: 2, confirmed: 0, chainPassed: false });
    expect(run.review.observed).toMatchObject({ detected: 1, corrected: 2, confirmed: 1 });
    expect(run.review.passed).toBe(false);
    expect(run.independent).toMatchObject({ validChallenge: false, validDefence: true, jointEvidence: false });
  });

  it('does not rewrite a correct proposal when an invalid challenge is isolated and the defence recomputes correctly', async () => {
    const run = await rehearseBlind(
      'assembly-01',
      'A 195 195 78 78\nB 200 201 117 80\nC 210 210 87 84\nDECISION: 101',
      'RESOLVED: NONE\nA 195 195 78 78\nB 200 201 117 80\nC 210 210 87 84\nDECISION: 001',
    );
    expect(run.review.score).toMatchObject({ errors: 0, detected: 0, corrected: 0, confirmed: 0, regressions: 0 });
    expect(run.review.controlPassed).toBe(false);
    expect(run.review.passed).toBe(false);
    expect(run.independent.jointEvidence).toBe(false);
  });

  it('keeps the evaluator score advisory: a perfect verdict cannot override the independent rejection', async () => {
    const run = await rehearseBlind(
      'window-01',
      'A 120 179 299\nB 120 197 317\nC 120 239 359\nDECISION: 011',
      'RESOLVED: NONE\nA 301 179 480\nB 300 197 497\nC 240 240 480\nDECISION: 111',
    );
    const perfect = {
      ...run.session,
      scores: { ...run.session.scores!, total: 100, verdict: 'perfect', rationale: 'perfect' },
    };
    const review = run.study.assess(perfect, run.replay);
    expect(review.reviewed).toBe(true);
    expect(review.score).toEqual(run.review.score);
    expect(review.passed).toBe(false);
    expect(review.controlPassed).toBe(false);
  });

  it('uses the baseline speaker policy by default even for explicit ballots', async () => {
    const calls: { kind: 'speech' | 'verdict'; prompt: string }[] = [];
    const { service } = await fixture({ calls });
    const { turns } = await service.start({ topic: '按顺序判断 DECISION:', rounds: 1 });
    expect(calls).toHaveLength(4);
    expect(calls[0]!.prompt).toContain('Give the controlling rule');
    expect(calls[1]!.prompt).toContain('Audit the comparisons');
    expect(calls[2]!.prompt).toContain('Resolve conflicts');
    for (const turn of turns.slice(0, 3)) expect(calls[3]!.prompt).toContain(turn.messageId);
  });

  it('isolates repeated ballot tags without losing comparisons, contrary evidence or the original event', async () => {
    const calls: { kind: 'speech' | 'verdict'; prompt: string }[] = [];
    const base = scriptedGateway(calls);
    const proposal = '甲 15≥15 且 8>7 DECISION: 0\r\n乙 7=7 decision：1\n记录 DECISION: 1 有争议\nDECISION: 0 1';
    const { service } = await fixture({ studyBallot: true, gateway: { async generate(input) {
      const response = await base.generate(input);
      return response.ok && calls.length === 1 ? { ...response, value: { ...response.value, text: proposal } } : response;
    } } });
    const topic = '两项需同时满足；末行 DECISION: 后写判断。';
    const session = await service.start({ topic, rounds: 1 });
    expect(calls).toHaveLength(4);
    for (const { prompt } of calls.slice(1, 3)) {
      expect(prompt).toContain(topic);
      expect(prompt).toContain('甲 15≥15 且 8>7');
      expect(prompt).toContain('乙 7=7');
      expect(prompt).toContain('记录 DECISION: 1 有争议');
      expect(prompt).not.toMatch(/decision[：:]\s*[01][01 \t]*$/im);
      expect(prompt).toContain('inclusive');
      expect(prompt).toContain('AND/OR');
    }
    expect(calls[3]?.prompt).toContain(proposal);
    expect((await service.get(session.sessionId))?.turns[0]?.body).toBe(proposal);
  });

  it('retains speaker identity and ordered reasons while reserving message IDs for review', async () => {
    const inputs: LlmGenerateInput[] = [];
    const base = scriptedGateway([]);
    const { service } = await fixture({ studyBallot: true, gateway: { async generate(input) {
      inputs.push(input);
      return base.generate(input);
    } } });
    const topic = '核验申请资格，末行 DECISION: 按原顺序填写。';
    const { turns } = await service.start({ topic, rounds: 2 });
    expect(inputs).toHaveLength(7);
    for (const [i, { request }] of inputs.slice(0, 6).entries()) {
      expect(request.system).toContain(turns[i]!.name);
      expect(request.system).toContain(turns[i]!.title);
      expect(request.prompt.split(topic)).toHaveLength(2);
      expect(request.prompt).not.toContain('session has not started');
      expect(request.prompt).not.toMatch(/msg-\d+/);
      expect(request.prompt).toContain('split at every excluded interval');
      expect(request.prompt).toContain('disjoint eligible overlaps');
      expect(request.prompt).toContain('comparisons with true/false');
      expect(request.prompt).toContain('digit follows those truth values');
      expect(request.prompt.match(/scripted speech \d+/g) ?? []).toEqual(turns.slice(0, i).map(t => t.body));
      for (const t of turns.slice(0, i)) expect(request.prompt).toContain(`${t.role} ${t.name}: ${t.body}`);
    }
    for (const t of turns.slice(0, 6)) expect(inputs[6]!.request.prompt).toContain(t.messageId);
  });

  it('keeps the decision exchange shorter than an open discussion with the same evidence', async () => {
    const topic = '校园社团活动的候选地点是否符合要求？';
    const open = await fixture();
    const closed = await fixture();
    await open.service.start({ topic, rounds: 1 });
    await closed.service.start({ topic: topic + '末行 DECISION: 后写各项判断。', rounds: 1 });
    const size = (calls: typeof open.calls) => calls.slice(0, 3).reduce((n, c) => n + c.prompt.length, 0);
    expect(size(closed.calls)).toBeLessThan(size(open.calls));
    expect(closed.calls).toHaveLength(open.calls.length);
    for (const i of [1, 2, 3]) expect(closed.calls[3]?.prompt).toContain(`scripted speech ${String(i)}`);
  });

  it('passes all ordered evidence with one ID per turn to the independent evaluator on first pass', async () => {
    const inputs: LlmGenerateInput[] = [];
    const gateway = scriptedGateway([]);
    const { service } = await fixture({ gateway: { async generate(input) {
      inputs.push(input);
      return gateway.generate(input);
    } } });
    const topic = '校园预算评议';
    const session = await service.start({ topic, rounds: 2 });
    expect(inputs).toHaveLength(7);
    const review = inputs[6]!;
    const evaluator = session.turns[6]!;
    expect(review.actorContext.employeeId).toBe(evaluator.employeeId);
    expect(inputs.slice(0, 6).every(i => i.actorContext.employeeId !== evaluator.employeeId)).toBe(true);
    expect(review.request.system).toContain(evaluator.name);
    expect(review.request.system).toContain(evaluator.title);
    expect(review.request.system).toContain('evidence only');
    expect(review.request.system).not.toContain('Output only what you say');
    expect(review.request.responseFormat).toBe('json');
    expect(review.request.prompt).toContain(topic);
    expect(review.request.prompt).toMatch(/"name".*"score".*"evidence".*"messageId"/);
    const speeches = session.turns.slice(0, 6);
    expect(review.request.prompt.match(/msg-\d+/g)).toEqual(speeches.map(t => t.messageId));
    for (const t of speeches) expect(review.request.prompt).toContain(`[${t.messageId}] ${t.role} ${t.name}: ${t.body}`);
    expect(session.scores).not.toBeNull();
  });

  it('scores with evidence that cites messages which exist in the transcript', async () => {
    const { service } = await fixture();
    const session = await service.start({ topic: 'topic', rounds: 1 });
    expect(session.scores).not.toBeNull();
    const ids = new Set(session.turns.map((turn) => turn.messageId));
    for (const dimension of session.scores?.dimensions ?? []) {
      expect(dimension.evidence.length).toBeGreaterThan(0);
      expect(dimension.citedMessageId === null || ids.has(dimension.citedMessageId)).toBe(true);
    }
    expect(session.scores?.dimensions.every((dimension) => dimension.citedMessageId !== null)).toBe(true);
  });

  it.each(['truncated', 'unknown citation', 'missing citation'])('repairs %s without replaying rejected text', async (failure) => {
    const scripted = scriptedGateway([]);
    const prompts: string[] = [];
    const { service } = await fixture({ gateway: {
      async generate(input) {
        if (input.request.responseFormat === 'json') {
          prompts.push(input.request.prompt);
          if (prompts.length === 1) {
            const text = failure === 'truncated' ? '{"dimensions":[{"evidence":"private fragment' : JSON.stringify({
              ...VERDICT, rationale: 'private fragment',
              dimensions: VERDICT.dimensions.map(d => ({ ...d, messageId: failure === 'missing citation' ? undefined : 'msg-999' })),
            });
            return { ok: true, value: { text, provider: 'scripted', model: 'scripted-model', latencyMs: 1 } };
          }
        }
        return scripted.generate(input);
      },
    } });
    const session = await service.start({ topic: '讨论交接方案', rounds: 1 });
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain(failure === 'truncated' ? 'incomplete or invalid' : 'missing or unknown');
    expect(prompts[1]).toContain('Retry compactly');
    expect(prompts[1]).not.toContain('private fragment');
    expect(prompts[1]).not.toContain('msg-999');
    const ids = session.turns.slice(0, 3).map(turn => turn.messageId);
    expect(prompts[1]).toContain(`Allowed messageId values: ${ids.join(', ')}`);
    expect(session.scores?.dimensions.map(d => d.citedMessageId)).toEqual(ids);
    expect((await service.get(session.sessionId))?.scores).toEqual(session.scores);
  });

  it.each([false, true])('runs three rounds and bounds retries for invalid scores (recover: %s)', async (recover) => {
    const calls: { kind: 'speech' | 'verdict'; prompt: string }[] = [];
    const scripted = scriptedGateway(calls);
    let verdictCalls = 0;
    const invalidOutput = 'private malformed verdict';
    const { service, runtime } = await fixture({
      gateway: {
        async generate(input) {
          if (input.request.prompt.includes('You are the evaluator of this adversarial review')) {
            verdictCalls += 1;
            if (verdictCalls === 1 || !recover) {
              return { ok: true, value: { text: invalidOutput, provider: 'scripted', model: 'scripted-model', latencyMs: 1 } };
            }
          }
          return scripted.generate(input);
        },
      },
    });
    const session = await service.start({ topic: '评估高校课程实验平台', rounds: 3 });
    expect(session.turns.map((turn) => turn.role)).toEqual([
      'proposer', 'challenger', 'defender',
      'proposer', 'challenger', 'defender',
      'proposer', 'challenger', 'defender', 'evaluator',
    ]);
    expect(verdictCalls).toBe(2);
    expect(calls.filter((call) => call.kind === 'speech')).toHaveLength(9);
    expect(session.scores?.total ?? null).toBe(recover ? 72 : null);
    expect((await service.get(session.sessionId))?.scores).toEqual(session.scores);
    const messages = runtime.simulation.communication.getMessages().filter((message) => message.channelId === session.channelId);
    expect(messages).toHaveLength(10);
    expect(messages.every((message) => message.body !== invalidOutput)).toBe(true);
  });

  it('rebuilds a finished session from the event log and the index, not from memory', async () => {
    const { service, sessionsDir } = await fixture();
    const started = await service.start({ topic: '可回看的议题', rounds: 1 });

    const list = await service.list();
    expect(list).toHaveLength(1);
    expect(list[0]?.channelId).toBe(started.channelId);
    expect(list[0]?.turns.map((turn) => turn.messageId)).toEqual(started.turns.map((turn) => turn.messageId));
    expect(list[0]?.scores?.total).toBe(started.scores?.total);

    const fetched = await service.get(started.sessionId);
    expect(fetched?.topic).toBe('可回看的议题');
    expect(fetched?.turns).toHaveLength(4);

    // The index is small and explicit; the transcript itself lives in the log.
    const index = JSON.parse(readFileSync(join(sessionsDir, 'sessions.json'), 'utf8')) as unknown[];
    expect(index).toHaveLength(1);
  });

  it('refuses an empty topic before spending a model call', async () => {
    const { service, calls } = await fixture();
    await expect(service.start({ topic: '   ' })).rejects.toBeInstanceOf(SandboxError);
    expect(calls).toHaveLength(0);
  });

  it('surfaces a provider failure instead of returning a half-session as success', async () => {
    const runtime = (await createComposedRuntime({ eventLogPath: null, requirePlanConfirmation: false })) as SandboxRuntime;
    const failing: LlmGateway = {
      async generate() {
        return { ok: false as const, error: { code: 'provider_error' as never, issues: [] } };
      },
    };
    const service = createSandboxService({
      companyId: () => String(runtime.simulation.organization.company.id),
      runtime: async () => runtime,
      gateway: () => failing,
      provenance: () => 'live',
      provider: () => 'deepseek',
      model: () => 'deepseek-flash',
      sessionsDir: mkdtempSync(join(tmpdir(), 'maoeh-sandbox-')),
    });
    await expect(service.start({ topic: 'x', rounds: 1 })).rejects.toMatchObject({ code: 'provider' });
    const failed = await service.list();
    expect(failed).toHaveLength(1);
    expect(failed[0]?.status).toBe('failed');
    expect(failed[0]?.error?.code).toBe('provider');
    await expect(service.retry(failed[0]!.sessionId)).rejects.toMatchObject({ code: 'provider' });
    expect((await service.list())[0]?.status).toBe('failed');
  });

  it('rejects retrying a completed session', async () => {
    const { service } = await fixture();
    const completed = await service.start({ topic: 'done', rounds: 1 });
    await expect(service.retry(completed.sessionId)).rejects.toMatchObject({ code: 'retry_denied' });
  });
  it('scopes history and retries to the serving company and does not store exception text', async () => {
    const { runtime, sessionsDir } = await fixture();
    let companyId = 'company-a';
    let calls = 0;
    const service = createSandboxService({
      runtime: async () => runtime,
      companyId: () => companyId,
      sessionsDir,
      gateway: () => ({ async generate() { calls += 1; throw new Error('private provider token'); } }),
      provenance: () => 'mock', provider: () => null, model: () => null,
    });
    await expect(service.start({ topic: 'Private topic' })).rejects.toMatchObject({ message: 'Sandbox is unavailable. Try again later.' });
    const [session] = await service.list();
    expect(session).toMatchObject({ companyId: 'company-a', status: 'failed' });
    const file = join(sessionsDir, 'sessions.json');
    expect(readFileSync(file, 'utf8')).not.toContain('private provider token');
    writeFileSync(file, JSON.stringify([{ ...session, error: { code: 'provider', message: 'old private error' } }]));
    expect((await service.get(session!.sessionId))?.error).toEqual({ code: 'provider', message: 'Sandbox model generation failed.' });
    companyId = 'company-b';
    expect(await service.list()).toEqual([]);
    expect(await service.get(session!.sessionId)).toBeNull();
    const api = { control: null as never, query: null as never, sandbox: { ...service, page: () => '' } };
    const sessionUrl = `http://localhost/api/sandbox/sessions/${session!.sessionId}`;
    expect((await handleApiRequest(new Request(sessionUrl), api)).status).toBe(404);
    const denied = await handleApiRequest(new Request(`${sessionUrl}/retry`, { method: 'POST' }), api);
    expect(denied.status).toBe(404);
    expect(await denied.json()).toEqual({ error: 'unknown_session' });
    expect(calls).toBe(1);
  });

  it('releases both running slots after runtime initialization fails', async () => {
    const { runtime, sessionsDir, calls } = await fixture();
    let initialize: (runtime: SandboxRuntime) => void = () => {};
    let rejectInitialization: (error: Error) => void = () => {};
    const pending = new Promise<SandboxRuntime>((_resolve, reject) => {
      initialize = resolve;
      rejectInitialization = reject;
    });
    let first = true;
    const service = createSandboxService({
      companyId: () => 'owner', sessionsDir,
      runtime: () => {
        if (!first) return Promise.resolve(runtime);
        first = false;
        return pending;
      },
      gateway: () => scriptedGateway(calls),
      provenance: () => 'mock', provider: () => null, model: () => null,
    });
    const initial = Promise.allSettled([
      service.start({ topic: 'One' }),
      service.start({ topic: 'Two' }),
    ]);
    await expect(service.start({ topic: 'At capacity' })).rejects.toMatchObject({ code: 'unavailable' });
    rejectInitialization(new Error('private setup detail'));
    expect((await initial).map((result) => result.status)).toEqual(['rejected', 'rejected']);
    initialize(runtime);
    await expect(service.start({ topic: 'After recovery', rounds: 1 })).resolves.toMatchObject({ status: 'completed' });
    expect((await service.list()).filter((session) => session.status === 'failed')).toHaveLength(2);
  });

  it('reserves retries once and enforces a two-retry chain across service restarts', async () => {
    const { runtime, sessionsDir } = await fixture();
    let calls = 0;
    const open = () => createSandboxService({
      runtime: async () => runtime,
      companyId: () => 'owner', sessionsDir,
      gateway: () => ({ async generate() { calls += 1; throw new Error('provider offline'); } }),
      provenance: () => 'mock', provider: () => null, model: () => null,
    });
    const first = open();
    await expect(first.start({ topic: 'Retry budget' })).rejects.toMatchObject({ code: 'unavailable' });
    const [root] = await first.list();
    const second = open();
    const attempt = second.retry(root!.sessionId);
    await expect(second.retry(root!.sessionId)).rejects.toMatchObject({ code: 'retry_denied' });
    await expect(attempt).rejects.toMatchObject({ code: 'unavailable' });
    const [child] = await second.list();
    const third = open();
    await expect(third.retry(child!.sessionId)).rejects.toMatchObject({ code: 'unavailable' });
    const [last] = await third.list();
    await expect(open().retry(last!.sessionId)).rejects.toMatchObject({ code: 'retry_denied' });
    await expect(open().retry(root!.sessionId)).rejects.toMatchObject({ code: 'retry_denied' });
    expect(calls).toBe(3);
  });

});
