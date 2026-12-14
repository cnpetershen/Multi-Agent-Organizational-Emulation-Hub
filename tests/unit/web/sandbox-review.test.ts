import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ballotOf,
  buildSandboxReviewTrace,
  parseSandboxSessions,
  type SandboxRole,
  type SandboxSessionView,
  type SandboxTurnView,
} from '../../../apps/web/src/sandbox-review';

const SCORES = {
  dimensions: [
    { name: 'challenge', score: 8, evidence: 'uses the source rows', citedMessageId: 'msg-2' },
  ],
  total: 80,
  verdict: 'grounded',
  rationale: 'evidence is readable',
};

function turn(
  seq: number,
  role: SandboxRole,
  body: string,
): SandboxTurnView {
  return {
    seq,
    messageId: `msg-${String(seq)}`,
    eventId: `evt-${String(seq)}`,
    channelId: 'sandbox-chan-1',
    atSim: seq,
    role,
    employeeId: `employee-${role}`,
    name: `${role} name`,
    title: `${role} title`,
    body,
  };
}

function session(turns: readonly SandboxTurnView[], rounds = 1): SandboxSessionView {
  return {
    sessionId: 'sandbox-session-1',
    companyId: 'future-ai-lab',
    channelId: 'sandbox-chan-1',
    topic: 'a topic',
    rounds,
    roles: [
      { role: 'proposer', employeeId: 'employee-proposer', name: 'Proposer', title: 'CTO' },
      { role: 'challenger', employeeId: 'employee-challenger', name: 'Challenger', title: 'QA' },
      { role: 'defender', employeeId: 'employee-defender', name: 'Defender', title: 'Engineer' },
      { role: 'evaluator', employeeId: 'employee-evaluator', name: 'Evaluator', title: 'CEO' },
    ],
    turns,
    scores: null,
    provenance: 'mock',
    provider: 'scripted',
    model: 'scripted-model',
    startedAt: '2026-12-14T00:00:00.000Z',
    finishedAt: '2026-12-14T00:00:01.000Z',
    durationMs: 1000,
    status: 'completed',
    error: null,
  };
}

describe('G2.1 sandbox review projection', () => {
  it('parses the real sessions envelope and keeps every message reference', () => {
    const parsed = parseSandboxSessions({
      sessions: [{
        ...session([turn(1, 'proposer', 'proposal'), turn(2, 'challenger', 'challenge')]),
        scores: SCORES,
        roles: [{ role: 'proposer', employeeId: 'employee-proposer', name: 'Proposer', title: 'CTO' }],
      }],
    });
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.turns[1]).toMatchObject({
      messageId: 'msg-2', eventId: 'evt-2', role: 'challenger', body: 'challenge',
    });
    expect(parsed[0]?.scores?.dimensions[0]?.citedMessageId).toBe('msg-2');
    expect(() => parseSandboxSessions({})).toThrow(/sessions/);
  });

  it('separates an error found by the independent challenge from a change it never raised', () => {
    const trace = buildSandboxReviewTrace(session([
      turn(1, 'proposer', 'basis\nDECISION: 111'),
      turn(2, 'challenger', 'independent calculation\nDECISION: 100'),
      turn(3, 'defender', 'RESOLVED: 2,3\nDECISION: 100'),
      turn(4, 'evaluator', '{"dimensions":[]}'),
    ]));
    expect(trace.canonicalReview).toBe(true);
    expect(trace.stages.map((stage) => stage.id)).toEqual(['proposal', 'challenge', 'defence', 'correction', 'verdict']);
    expect(trace.stages[3]).toMatchObject({ id: 'correction', turn: null, messages: [], derived: true });
    expect(trace.stages.flatMap((stage) => stage.messages.map((message) => message.messageId)))
      .toEqual(['msg-1', 'msg-2', 'msg-3', 'msg-4']);
    expect(trace.challengedPositions).toEqual([2, 3]);
    expect(trace.finalChangedPositions).toEqual([2, 3]);
    expect(trace.challengeDrivenPositions).toEqual([2, 3]);
    expect(trace.unpromptedFinalPositions).toEqual([]);
    expect(trace.proposerSelfCorrectedPositions).toEqual([]);
    expect(trace.challengeComparable).toBe(true);
    expect(trace.finalComparable).toBe(true);
    expect(trace.stages[1]?.messages[0]?.messageId).toBe('msg-2');
    expect(trace.stages[2]?.messages[0]?.messageId).toBe('msg-3');
  });

  it('labels a later proposer vote change outside the challenge as the proposer self-correction', () => {
    const trace = buildSandboxReviewTrace(session([
      turn(1, 'proposer', 'initial\nDECISION: 111'),
      turn(2, 'challenger', 'same vote\nDECISION: 111'),
      turn(3, 'defender', 'same vote\nDECISION: 111'),
      turn(4, 'proposer', 'revised\nDECISION: 110'),
      turn(5, 'challenger', 'same vote\nDECISION: 111'),
      turn(6, 'defender', 'same vote\nDECISION: 111'),
      turn(7, 'evaluator', '{}'),
    ], 2));
    expect(trace.canonicalReview).toBe(false);
    expect(trace.stages).toEqual([]);
    expect(trace.challengedPositions).toEqual([]);
    expect(trace.proposerSelfCorrectedPositions).toEqual([3]);
    expect(trace.challengeDrivenPositions).toEqual([]);
    expect(trace.proposerRevisions).toHaveLength(1);
    expect(trace.proposerRevisions[0]?.messageId).toBe('msg-4');
  });

  it('labels an unprompted final-vote change separately and does not call the challenge its source', () => {
    const trace = buildSandboxReviewTrace(session([
      turn(1, 'proposer', 'initial\nDECISION: 111'),
      turn(2, 'challenger', 'same vote\nDECISION: 111'),
      turn(3, 'defender', 'late change\nDECISION: 110'),
      turn(4, 'evaluator', '{}'),
    ]));
    expect(trace.challengedPositions).toEqual([]);
    expect(trace.finalChangedPositions).toEqual([3]);
    expect(trace.challengeDrivenPositions).toEqual([]);
    expect(trace.unpromptedFinalPositions).toEqual([3]);
  });

  it('does not credit an invalid multi-DECISION challenge as a detected error', () => {
    const trace = buildSandboxReviewTrace(session([
      turn(1, 'proposer', 'initial\nDECISION: 111'),
      turn(2, 'challenger', '359\nDECISION: 010\nDECISION: 100'),
      turn(3, 'defender', 'RESOLVED: 2,3\nDECISION: 100'),
      turn(4, 'evaluator', '{}'),
    ]));
    expect(trace.challengeBallot).toBeNull();
    expect(trace.challengeComparable).toBe(false);
    expect(trace.challengedPositions).toEqual([]);
    expect(trace.challengeDrivenPositions).toEqual([]);
    expect(trace.unpromptedFinalPositions).toEqual([2, 3]);
  });

  it('keeps an open discussion traceable without inventing a ballot comparison', () => {
    const trace = buildSandboxReviewTrace(session([
      turn(1, 'proposer', 'proposal text'),
      turn(2, 'challenger', 'challenge text'),
      turn(3, 'defender', 'answer text'),
      turn(4, 'evaluator', '{"dimensions":[]}'),
    ]));
    expect(trace.challengeComparable).toBe(false);
    expect(trace.finalComparable).toBe(false);
    expect(trace.challengedPositions).toEqual([]);
    expect(trace.finalChangedPositions).toEqual([]);
    expect(trace.allTurns).toHaveLength(4);
    expect(trace.canonicalReview).toBe(true);
    expect(trace.stages.every((stage) => stage.messages.length <= 1)).toBe(true);
  });

  it('replays the original messages in event sequence order even if the payload is out of order', () => {
    const trace = buildSandboxReviewTrace(session([
      turn(4, 'evaluator', '{}'),
      turn(2, 'challenger', 'challenge\nDECISION: 010'),
      turn(1, 'proposer', 'proposal\nDECISION: 111'),
      turn(3, 'defender', 'RESOLVED: 1\nDECISION: 010'),
    ]));
    expect(trace.canonicalReview).toBe(true);
    expect(trace.allTurns.map((entry) => entry.seq)).toEqual([1, 2, 3, 4]);
    expect(trace.stages.map((stage) => stage.messages.map((message) => message.seq))).toEqual([
      [1], [2], [3], [], [4],
    ]);
  });

  it('does not fabricate five stages when the session is not the completed one-round four-role protocol', () => {
    const wrongOrder = buildSandboxReviewTrace(session([
      turn(1, 'proposer', 'proposal'),
      turn(2, 'defender', 'defence'),
      turn(3, 'challenger', 'challenge'),
      turn(4, 'evaluator', '{}'),
    ]));
    expect(wrongOrder.canonicalReview).toBe(false);
    expect(wrongOrder.stages).toEqual([]);
    expect(wrongOrder.allTurns).toHaveLength(4);
    const running = buildSandboxReviewTrace({
      ...session([
        turn(1, 'proposer', 'proposal'),
        turn(2, 'challenger', 'challenge'),
        turn(3, 'defender', 'defence'),
        turn(4, 'evaluator', '{}'),
      ]),
      status: 'running',
    });
    expect(running.canonicalReview).toBe(false);
    expect(running.stages).toEqual([]);
    const repeated = buildSandboxReviewTrace(session([
      turn(1, 'proposer', 'proposal'),
      { ...turn(2, 'challenger', 'challenge'), employeeId: 'employee-proposer' },
      turn(3, 'defender', 'defence'),
      turn(4, 'evaluator', '{}'),
    ]));
    expect(repeated.canonicalReview).toBe(false);
    expect(repeated.stages).toEqual([]);
  });

  it('only accepts one final DECISION line', () => {
    expect(ballotOf('basis\r\nDECISION: 010\r\n')).toBe('010');
    expect(ballotOf('DECISION: 010\nmore text')).toBeNull();
    expect(ballotOf('DECISION: 010\nDECISION: 100')).toBeNull();
  });

  it('mounts the same read-only review panel in the existing Communications and Theater pages', () => {
    for (const page of ['Communications', 'Theater']) {
      const source = readFileSync(
        new URL(`../../../apps/web/src/pages/${page}.tsx`, import.meta.url),
        'utf8',
      );
      expect(source).toContain("import { SandboxReviewPanel } from '../components/SandboxReviewPanel';");
      expect(source).toContain('<SandboxReviewPanel control={control} />');
    }
    expect(existsSync(new URL('../../../apps/web/src/pages/SandboxReview.tsx', import.meta.url))).toBe(false);
    const panel = readFileSync(
      new URL('../../../apps/web/src/components/SandboxReviewPanel.tsx', import.meta.url),
      'utf8',
    );
    expect(panel).toContain('trace?.canonicalReview');
    expect(panel).toContain('sandboxReview.notCanonical');
    expect(panel).toContain('stage.derived');
  });
});
