import { readNumber, readString, type Row } from './api';

/**
 * Read-only projection of a 赛博沙盘 session for the existing communication/theater pages.
 *
 * The transcript remains the source of truth: this module only narrows the API payload and
 * compares the machine-readable votes that are actually present in those messages. A position
 * difference is never called an error here; it is a structural difference. Whether a difference
 * is right is decided by the independent scorer or a frozen truth, not by this view.
 */

export type SandboxRole = 'proposer' | 'challenger' | 'defender' | 'evaluator';
const SANDBOX_ROLES: readonly SandboxRole[] = ['proposer', 'challenger', 'defender', 'evaluator'];

export interface SandboxRoleView {
  readonly role: SandboxRole;
  readonly employeeId: string;
  readonly name: string;
  readonly title: string;
}

export interface SandboxTurnView {
  readonly seq: number;
  readonly messageId: string;
  readonly eventId: string;
  readonly channelId: string;
  readonly atSim: number;
  readonly role: SandboxRole;
  readonly employeeId: string;
  readonly name: string;
  readonly title: string;
  readonly body: string;
}

export interface SandboxDimensionView {
  readonly name: string;
  readonly score: number;
  readonly evidence: string;
  readonly citedMessageId: string | null;
}

export interface SandboxScoresView {
  readonly dimensions: readonly SandboxDimensionView[];
  readonly total: number;
  readonly verdict: string;
  readonly rationale: string;
}

export interface SandboxSessionView {
  readonly sessionId: string;
  readonly companyId: string | null;
  readonly channelId: string;
  readonly topic: string;
  readonly rounds: number;
  readonly roles: readonly SandboxRoleView[];
  readonly turns: readonly SandboxTurnView[];
  readonly scores: SandboxScoresView | null;
  readonly provenance: 'live' | 'mock' | 'unknown';
  readonly provider: string | null;
  readonly model: string | null;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly durationMs: number;
  readonly status: 'running' | 'completed' | 'failed';
  readonly error: string | null;
}

function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function rowOf(value: unknown, where: string): Row {
  if (!isRow(value)) throw new Error(`${where} must be an object`);
  return value;
}

function textOf(value: unknown, where: string): string {
  if (typeof value !== 'string' || value === '') throw new Error(`${where} must be a non-empty string`);
  return value;
}

function optionalText(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

function roleOf(value: unknown, where: string): SandboxRole {
  if (typeof value !== 'string' || !(SANDBOX_ROLES as readonly string[]).includes(value)) {
    throw new Error(`${where} must be a sandbox role`);
  }
  return value as SandboxRole;
}

function parseTurn(value: unknown, where: string): SandboxTurnView {
  const row = rowOf(value, where);
  return {
    seq: readNumber(row['seq']),
    messageId: textOf(row['messageId'], `${where}.messageId`),
    eventId: textOf(row['eventId'], `${where}.eventId`),
    channelId: textOf(row['channelId'], `${where}.channelId`),
    atSim: readNumber(row['atSim']),
    role: roleOf(row['role'], `${where}.role`),
    employeeId: textOf(row['employeeId'], `${where}.employeeId`),
    name: readString(row['name'], ''),
    title: readString(row['title'], ''),
    body: typeof row['body'] === 'string' ? row['body'] : '',
  };
}

function parseScores(value: unknown, where: string): SandboxScoresView | null {
  if (value === null || value === undefined) return null;
  const row = rowOf(value, where);
  const dimensions = Array.isArray(row['dimensions'])
    ? (row['dimensions'] as readonly unknown[]).map((entry, index) => {
      const dimension = rowOf(entry, `${where}.dimensions[${String(index)}]`);
      return {
        name: readString(dimension['name'], ''),
        score: readNumber(dimension['score']),
        evidence: readString(dimension['evidence'], ''),
        citedMessageId: optionalText(dimension['citedMessageId']),
      };
    })
    : [];
  return {
    dimensions,
    total: readNumber(row['total']),
    verdict: readString(row['verdict'], ''),
    rationale: readString(row['rationale'], ''),
  };
}

function parseSession(value: unknown, where: string): SandboxSessionView {
  const row = rowOf(value, where);
  const roles = Array.isArray(row['roles'])
    ? (row['roles'] as readonly unknown[]).map((entry, index) => {
      const role = rowOf(entry, `${where}.roles[${String(index)}]`);
      return {
        role: roleOf(role['role'], `${where}.roles[${String(index)}].role`),
        employeeId: textOf(role['employeeId'], `${where}.roles[${String(index)}].employeeId`),
        name: readString(role['name'], ''),
        title: readString(role['title'], ''),
      };
    })
    : [];
  const turns = Array.isArray(row['turns'])
    ? (row['turns'] as readonly unknown[]).map((entry, index) => parseTurn(entry, `${where}.turns[${String(index)}]`))
    : [];
  const provenance = row['provenance'] === 'live' || row['provenance'] === 'mock' ? row['provenance'] : 'unknown';
  const status = row['status'] === 'running' || row['status'] === 'failed' ? row['status'] : 'completed';
  const errorRow = isRow(row['error']) ? row['error'] : null;
  return {
    sessionId: textOf(row['sessionId'], `${where}.sessionId`),
    companyId: optionalText(row['companyId']),
    channelId: textOf(row['channelId'], `${where}.channelId`),
    topic: textOf(row['topic'], `${where}.topic`),
    rounds: readNumber(row['rounds'], 1),
    roles,
    turns,
    scores: parseScores(row['scores'], `${where}.scores`),
    provenance,
    provider: optionalText(row['provider']),
    model: optionalText(row['model']),
    startedAt: readString(row['startedAt'], ''),
    finishedAt: readString(row['finishedAt'], ''),
    durationMs: readNumber(row['durationMs']),
    status,
    error: errorRow === null ? null : optionalText(errorRow['message']) ?? optionalText(errorRow['code']),
  };
}

export function parseSandboxSessions(value: unknown): readonly SandboxSessionView[] {
  const root = rowOf(value, 'GET /api/sandbox/sessions response');
  if (!Array.isArray(root['sessions'])) throw new Error('GET /api/sandbox/sessions response.sessions must be an array');
  return (root['sessions'] as readonly unknown[]).map((entry, index) => parseSession(entry, `sessions[${String(index)}]`));
}

/** The one-decision, final-line ballot format used by the study protocol. */
export function ballotOf(text: string): string | null {
  const tags = text.match(/\bDECISION[：:]/giu) ?? [];
  if (tags.length !== 1) return null;
  return text.trimEnd().match(/(?:^|\n)DECISION:[ \t]*([01]+)\s*$/u)?.[1] ?? null;
}

export function changedPositions(before: string | null, after: string | null): readonly number[] {
  if (before === null || after === null || before.length === 0 || before.length !== after.length) return [];
  return [...before].flatMap((bit, index) => bit === after[index] ? [] : [index + 1]);
}

export type SandboxReviewStageId = 'proposal' | 'challenge' | 'defence' | 'correction' | 'verdict';

export interface SandboxReviewStageView {
  readonly id: SandboxReviewStageId;
  readonly turn: SandboxTurnView | null;
  readonly messages: readonly SandboxTurnView[];
  readonly ballot: string | null;
  /** True only for a comparison derived from actual ballots, never for a synthetic message. */
  readonly derived: boolean;
}

export interface SandboxReviewTrace {
  readonly session: SandboxSessionView;
  /** True only for one completed round with the four actual protocol messages in order. */
  readonly canonicalReview: boolean;
  /** Every original message, sorted by sequence; the transcript is not rewritten. */
  readonly allTurns: readonly SandboxTurnView[];
  readonly initialProposal: SandboxTurnView | null;
  readonly challengeTurn: SandboxTurnView | null;
  readonly defenceTurn: SandboxTurnView | null;
  readonly finalVoteTurn: SandboxTurnView | null;
  readonly verdictTurn: SandboxTurnView | null;
  readonly proposerRevisions: readonly SandboxTurnView[];
  readonly initialBallot: string | null;
  readonly challengeBallot: string | null;
  readonly defenceBallot: string | null;
  readonly finalBallot: string | null;
  readonly challengeComparable: boolean;
  readonly finalComparable: boolean;
  readonly challengedPositions: readonly number[];
  readonly finalChangedPositions: readonly number[];
  readonly challengeDrivenPositions: readonly number[];
  readonly unpromptedFinalPositions: readonly number[];
  readonly proposerSelfCorrectedPositions: readonly number[];
  readonly stages: readonly SandboxReviewStageView[];
}

export function buildSandboxReviewTrace(session: SandboxSessionView): SandboxReviewTrace {
  const allTurns = [...session.turns].sort((left, right) => left.seq - right.seq);
  const canonicalReview = session.rounds === 1
    && session.status === 'completed'
    && allTurns.length === SANDBOX_ROLES.length
    && allTurns.every((turn, index) => turn.role === SANDBOX_ROLES[index] && turn.channelId === session.channelId)
    && new Set(allTurns.map((turn) => turn.employeeId)).size === allTurns.length
    && new Set(allTurns.map((turn) => turn.messageId)).size === allTurns.length
    && new Set(allTurns.map((turn) => turn.eventId)).size === allTurns.length
    && new Set(allTurns.map((turn) => turn.seq)).size === allTurns.length;
  const proposerTurns = allTurns.filter((turn) => turn.role === 'proposer');
  const challengerTurns = allTurns.filter((turn) => turn.role === 'challenger');
  const defenderTurns = allTurns.filter((turn) => turn.role === 'defender');
  const evaluatorTurns = allTurns.filter((turn) => turn.role === 'evaluator');

  const initialProposal = proposerTurns[0] ?? null;
  const challengeTurn = challengerTurns[0] ?? null;
  const defenceTurn = defenderTurns[0] ?? null;
  const finalVoteTurn = defenderTurns.at(-1) ?? (proposerTurns.length > 1 ? proposerTurns.at(-1) ?? null : null);
  const verdictTurn = evaluatorTurns.at(-1) ?? null;
  const proposerRevisions = proposerTurns.slice(1);

  const initialBallot = initialProposal === null ? null : ballotOf(initialProposal.body);
  const challengeBallot = challengeTurn === null ? null : ballotOf(challengeTurn.body);
  const defenceBallot = defenceTurn === null ? null : ballotOf(defenceTurn.body);
  const finalBallot = finalVoteTurn === null ? null : ballotOf(finalVoteTurn.body);

  const challengeComparable = initialBallot !== null && challengeBallot !== null
    && initialBallot.length > 0 && initialBallot.length === challengeBallot.length;
  const finalComparable = initialBallot !== null && finalBallot !== null
    && initialBallot.length > 0 && initialBallot.length === finalBallot.length;
  const challengedPositions = challengeComparable
    ? changedPositions(initialBallot, challengeBallot)
    : [];
  const finalChangedPositions = finalComparable ? changedPositions(initialBallot, finalBallot) : [];
  const challengeDrivenPositions = finalChangedPositions.filter((position) => challengedPositions.includes(position));
  const unpromptedFinalPositions = finalChangedPositions.filter((position) => !challengedPositions.includes(position));

  const selfPositions = new Set<number>();
  for (const revision of proposerRevisions) {
    const revisionBallot = ballotOf(revision.body);
    if (initialBallot === null || revisionBallot === null || revisionBallot.length !== initialBallot.length) continue;
    const precedingChallenge = challengerTurns.filter((turn) => turn.seq < revision.seq).at(-1);
    const precedingBallot = precedingChallenge === undefined ? null : ballotOf(precedingChallenge.body);
    const flagged = (position: number): boolean =>
      precedingBallot !== null && precedingBallot.length === initialBallot.length
      && precedingBallot[position - 1] !== initialBallot[position - 1];
    for (const position of changedPositions(initialBallot, revisionBallot)) {
      if (!flagged(position)) selfPositions.add(position);
    }
  }

  const stages: readonly SandboxReviewStageView[] = canonicalReview ? [
    { id: 'proposal', turn: initialProposal, messages: initialProposal === null ? [] : [initialProposal], ballot: initialBallot, derived: false },
    { id: 'challenge', turn: challengeTurn, messages: challengeTurn === null ? [] : [challengeTurn], ballot: challengeBallot, derived: false },
    { id: 'defence', turn: defenceTurn, messages: defenceTurn === null ? [] : [defenceTurn], ballot: defenceBallot, derived: false },
    { id: 'correction', turn: null, messages: [], ballot: finalBallot, derived: true },
    { id: 'verdict', turn: verdictTurn, messages: verdictTurn === null ? [] : [verdictTurn], ballot: null, derived: false },
  ] : [];

  return {
    session,
    canonicalReview,
    allTurns,
    initialProposal,
    challengeTurn,
    defenceTurn,
    finalVoteTurn,
    verdictTurn,
    proposerRevisions,
    initialBallot,
    challengeBallot,
    defenceBallot,
    finalBallot,
    challengeComparable,
    finalComparable,
    challengedPositions,
    finalChangedPositions,
    challengeDrivenPositions,
    unpromptedFinalPositions,
    proposerSelfCorrectedPositions: [...selfPositions].sort((left, right) => left - right),
    stages,
  };
}

export function formatPositions(positions: readonly number[], noneLabel: string): string {
  return positions.length === 0 ? noneLabel : positions.join(', ');
}
