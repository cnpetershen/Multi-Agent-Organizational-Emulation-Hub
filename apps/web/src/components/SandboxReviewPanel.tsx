import { useEffect, useMemo, useState } from 'react';
import type { ConsoleControl } from '../control';
import { Empty, Panel, StatusPill } from '../components';
import { useJson } from '../hooks';
import { useI18n, type I18n, type MessageKey } from '../i18n';
import {
  buildSandboxReviewTrace,
  formatPositions,
  parseSandboxSessions,
  type SandboxReviewStageId,
  type SandboxReviewStageView,
  type SandboxReviewTrace,
  type SandboxRole,
  type SandboxSessionView,
  type SandboxTurnView,
} from '../sandbox-review';

const STAGES: readonly SandboxReviewStageId[] = ['proposal', 'challenge', 'defence', 'correction', 'verdict'];

function roleLabel(t: I18n['t'], role: SandboxRole): string {
  return t(`sandboxReview.detail.role.${role}` as MessageKey);
}

function stageLabel(t: I18n['t'], stage: SandboxReviewStageId): string {
  return t(`sandboxReview.stages.${stage}` as MessageKey);
}

function stageNote(t: I18n['t'], stage: SandboxReviewStageId): string {
  return t(`sandboxReview.stageNote.${stage}` as MessageKey);
}

function statusLabel(t: I18n['t'], status: SandboxSessionView['status']): string {
  return t(`sandboxReview.status.${status}` as MessageKey);
}

function provenanceLabel(t: I18n['t'], provenance: SandboxSessionView['provenance']): string {
  return t(`sandboxReview.provenance.${provenance}` as MessageKey);
}

function TurnBlock({ turn, t }: { turn: SandboxTurnView; t: I18n['t'] }) {
  return (
    <div className="sandbox-turn">
      <div className="sandbox-turn-head">
        <b>{roleLabel(t, turn.role)} · {turn.name}</b>
        <span>{turn.title}</span>
        <span>#{turn.seq} · t{turn.atSim}</span>
        <code>{turn.messageId}</code>
        <code>{turn.eventId}</code>
      </div>
      <pre className="sandbox-turn-body">{turn.body}</pre>
    </div>
  );
}

function AllTurns({ turns, t }: { turns: readonly SandboxTurnView[]; t: I18n['t'] }) {
  return turns.length === 0
    ? <p className="sandbox-note">{t('sandboxReview.messages.empty')}</p>
    : <>{turns.map((message) => <TurnBlock key={message.messageId} turn={message} t={t} />)}</>;
}

function ScoresBlock({ session, t }: { session: SandboxSessionView; t: I18n['t'] }) {
  const scores = session.scores;
  if (scores === null) return <p className="sandbox-note">{t('sandboxReview.verdict.noScores')}</p>;
  return (
    <div className="sandbox-scores">
      <div className="sandbox-score-head"><b>{scores.total}</b><span>/ 100 · {scores.verdict}</span></div>
      {scores.dimensions.map((dimension, index) => (
        <div className="sandbox-score-row" key={`${dimension.name}-${String(index)}`}>
          <span>{dimension.name}</span>
          <b>{dimension.score}</b>
          <span>{dimension.evidence}</span>
          <code>{dimension.citedMessageId ?? t('sandboxReview.verdict.uncited')}</code>
        </div>
      ))}
      {scores.rationale !== '' && <p className="sandbox-note">{scores.rationale}</p>}
    </div>
  );
}

function CorrectionSummary({ trace, t }: { trace: SandboxReviewTrace; t: I18n['t'] }) {
  const none = t('sandboxReview.ballot.none');
  return (
    <div className="sandbox-correction">
      <div className="sandbox-ballots">
        <span><small>{t('sandboxReview.ballot.before')}</small><code>{trace.initialBallot ?? '—'}</code></span>
        <span><small>{t('sandboxReview.ballot.challenge')}</small><code>{trace.challengeBallot ?? '—'}</code></span>
        <span><small>{t('sandboxReview.ballot.final')}</small><code>{trace.finalBallot ?? '—'}</code></span>
      </div>
      {(!trace.challengeComparable || !trace.finalComparable) && (
        <p className="sandbox-note">{t('sandboxReview.ballot.none')}</p>
      )}
      <dl className="sandbox-diff">
        <div>
          <dt>{t('sandboxReview.ballot.challenged')}</dt>
          <dd>{formatPositions(trace.challengeComparable ? trace.challengedPositions : [], none)}</dd>
        </div>
        <div>
          <dt>{t('sandboxReview.ballot.finalChanged')}</dt>
          <dd>{formatPositions(trace.finalComparable ? trace.finalChangedPositions : [], none)}</dd>
        </div>
        <div>
          <dt>{t('sandboxReview.ballot.challengeDriven')}</dt>
          <dd>{formatPositions(trace.finalComparable ? trace.challengeDrivenPositions : [], none)}</dd>
        </div>
        <div>
          <dt>{t('sandboxReview.ballot.unprompted')}</dt>
          <dd>{formatPositions(trace.finalComparable ? trace.unpromptedFinalPositions : [], none)}</dd>
        </div>
        <div>
          <dt>{t('sandboxReview.ballot.proposerSelf')}</dt>
          <dd>
            {trace.proposerRevisions.length === 0
              ? t('sandboxReview.ballot.noProposerRevision')
              : formatPositions(trace.proposerSelfCorrectedPositions, none)}
          </dd>
        </div>
      </dl>
      <p className="sandbox-note">
        {t('sandboxReview.ballot.sources', {
          before: trace.initialProposal?.messageId ?? '—',
          challenge: trace.challengeTurn?.messageId ?? '—',
          final: trace.finalVoteTurn?.messageId ?? '—',
        })}
      </p>
      <p className="sandbox-note">{t('sandboxReview.ballot.comparisonNote')}</p>
    </div>
  );
}

function StageCard({
  stage,
  index,
  trace,
  t,
}: {
  stage: SandboxReviewStageView;
  index: number;
  trace: SandboxReviewTrace;
  t: I18n['t'];
}) {
  return (
    <article className={`sandbox-stage sandbox-stage-${stage.id}`}>
      <div className="sandbox-stage-head">
        <span className="sandbox-stage-index">{String(index + 1)}</span>
        <b>{stageLabel(t, stage.id)}</b>
        <span className="sandbox-stage-note">{stageNote(t, stage.id)}</span>
        {stage.derived && <span className="sandbox-stage-derived">{t('sandboxReview.derived')}</span>}
      </div>
      {stage.turn !== null && (
        <div className="sandbox-stage-meta">
          <span>{roleLabel(t, stage.turn.role)} · {stage.turn.name}</span>
          <code>{stage.turn.messageId}</code>
          <code>{stage.turn.eventId}</code>
        </div>
      )}
      {stage.id === 'correction' && <CorrectionSummary trace={trace} t={t} />}
      {stage.id === 'verdict' ? (
        <>
          <ScoresBlock session={trace.session} t={t} />
          {trace.session.scores === null && trace.verdictTurn !== null && (
            <TurnBlock turn={trace.verdictTurn} t={t} />
          )}
        </>
      ) : stage.id === 'correction' ? null : stage.messages.length === 0 ? (
        <p className="sandbox-note">{t('sandboxReview.detail.noContent')}</p>
      ) : (
        stage.messages.map((message) => <TurnBlock key={message.messageId} turn={message} t={t} />)
      )}
    </article>
  );
}

/**
 * Independent review sessions belong to the sandbox runtime's own event log. This panel embeds
 * them in the existing Communications and Theater pages; it is not a second page and it never
 * starts a new session or claims a vote difference is a verified error.
 */
export function SandboxReviewPanel({ control }: { control: ConsoleControl }) {
  const i18n = useI18n();
  const { t } = i18n;
  const sessions = useJson('/api/sandbox/sessions', parseSandboxSessions, control.refreshToken);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replay, setReplay] = useState<{ sessionId: string; visible: number; playing: boolean } | null>(null);
  const list = sessions.data ?? [];
  const selected = list.find((entry) => entry.sessionId === selectedId) ?? list[0] ?? null;
  const trace = useMemo(() => selected === null ? null : buildSandboxReviewTrace(selected), [selected]);
  const selectedSessionId = selected?.sessionId ?? '';
  const canonical = trace?.canonicalReview === true;
  const activeReplay = replay !== null && replay.sessionId === selectedSessionId ? replay : null;
  const visibleStages = activeReplay === null
    ? STAGES.length
    : Math.min(STAGES.length, Math.max(1, activeReplay.visible));

  useEffect(() => {
    if (!canonical || activeReplay === null || !activeReplay.playing || activeReplay.visible >= STAGES.length) return;
    const timer = window.setTimeout(() => {
      setReplay((current) => current === null || current.sessionId !== selectedSessionId
        ? current
        : { ...current, visible: Math.min(STAGES.length, current.visible + 1) });
    }, 850);
    return () => window.clearTimeout(timer);
  }, [activeReplay, canonical, selectedSessionId]);

  useEffect(() => {
    if (!canonical || activeReplay === null || !activeReplay.playing || activeReplay.visible < STAGES.length) return;
    setReplay({ ...activeReplay, playing: false });
  }, [activeReplay, canonical]);

  const choose = (sessionId: string): void => {
    setSelectedId(sessionId);
    setReplay(null);
  };

  const togglePlay = (): void => {
    if (selected === null) return;
    if (activeReplay === null) {
      setReplay({ sessionId: selected.sessionId, visible: 1, playing: true });
      return;
    }
    if (activeReplay.playing) {
      setReplay({ ...activeReplay, playing: false });
      return;
    }
    if (activeReplay.visible >= STAGES.length) {
      setReplay({ sessionId: selected.sessionId, visible: 1, playing: true });
    } else {
      setReplay({ ...activeReplay, playing: true });
    }
  };

  const step = (): void => {
    if (selected === null) return;
    setReplay({
      sessionId: selected.sessionId,
      visible: Math.min(STAGES.length, visibleStages + 1),
      playing: false,
    });
  };

  const loading = sessions.status === 'loading' && sessions.data === null;
  const failed = sessions.status === 'failed' && sessions.data === null;

  return (
    <Panel
      title={t('sandboxReview.panel')}
      className="sandbox-review-panel"
      actions={(
        <>
          <span className="muted">{t('sandboxReview.sessionCount', { count: list.length })}</span>
          <a className="link" href="/api/sandbox" target="_blank" rel="noreferrer">{t('sandboxReview.openWorkbench')}</a>
        </>
      )}
    >
      <p className="sandbox-review-note">{t('sandboxReview.scopeNote')}</p>
      {loading ? (
        <Empty title={t('sandboxReview.loading')} />
      ) : failed ? (
        <Empty title={t('sandboxReview.loadFailed')} {...(sessions.error === null ? {} : { hint: sessions.error })} />
      ) : list.length === 0 ? (
        <Empty title={t('sandboxReview.empty')} hint={t('sandboxReview.emptyHint')} />
      ) : selected === null || trace === null ? (
        <Empty title={t('sandboxReview.empty')} hint={t('sandboxReview.emptyHint')} />
      ) : (
        <div className="sandbox-review-layout">
          <div className="sandbox-review-list">
            {list.map((entry) => (
              <button
                key={entry.sessionId}
                type="button"
                className={`sandbox-review-session ${entry.sessionId === selected.sessionId ? 'active' : ''}`}
                onClick={() => choose(entry.sessionId)}
              >
                <b>{entry.topic}</b>
                <span className="sandbox-review-session-meta">
                  <StatusPill value={entry.status} label={statusLabel(t, entry.status)} />
                  <span>{provenanceLabel(t, entry.provenance)}</span>
                </span>
                <small>
                  {t('sandboxReview.sessionMeta', { rounds: entry.rounds, turns: entry.turns.length })}
                  {entry.startedAt === '' ? '' : ` · ${entry.startedAt.slice(0, 16).replace('T', ' ')}`}
                </small>
              </button>
            ))}
          </div>
          <div className="sandbox-review-detail">
            <div className="sandbox-review-head">
              <div>
                <h4>{selected.topic}</h4>
                <span className="sandbox-review-sub">
                  {t('sandboxReview.detail.session')}: <code>{selected.sessionId}</code> · {provenanceLabel(t, selected.provenance)}
                </span>
              </div>
              {canonical && (
                <div className="sandbox-review-toolbar">
                  <button type="button" onClick={togglePlay}>
                    {activeReplay?.playing ? t('sandboxReview.replay.pause') : t('sandboxReview.replay.play')}
                  </button>
                  <button type="button" onClick={step}>{t('sandboxReview.replay.step')}</button>
                  {activeReplay !== null && (
                    <button type="button" onClick={() => setReplay(null)}>{t('sandboxReview.replay.reset')}</button>
                  )}
                  <span>{t('sandboxReview.replay.progress', { current: visibleStages, total: STAGES.length })}</span>
                </div>
              )}
            </div>
            <div className="sandbox-review-meta">
              <span>{t('sandboxReview.detail.channel')}: <code>{selected.channelId}</code></span>
              <span>{t('sandboxReview.detail.started')}: {selected.startedAt === '' ? '—' : selected.startedAt}</span>
              <span>{t('sandboxReview.detail.roles')}: {selected.roles.map((role) => roleLabel(t, role.role)).join(' / ')}</span>
              <a className="link" href={`/api/sandbox/sessions/${encodeURIComponent(selected.sessionId)}`} target="_blank" rel="noreferrer">
                {t('sandboxReview.detail.raw')}
              </a>
              {selected.error !== null && <span className="sandbox-error">{selected.error}</span>}
            </div>
            {canonical ? (
              <div className="sandbox-review-stages">
                {trace.stages.slice(0, visibleStages).map((stage, index) => (
                  <StageCard key={stage.id} stage={stage} index={index} trace={trace} t={t} />
                ))}
              </div>
            ) : (
              <div className="sandbox-review-stages">
                <p className="sandbox-note">{t('sandboxReview.notCanonical')}</p>
              </div>
            )}
            {canonical ? (
              <details className="sandbox-review-all">
                <summary>{t('sandboxReview.messages.all')} ({trace.allTurns.length})</summary>
                <AllTurns turns={trace.allTurns} t={t} />
              </details>
            ) : (
              <div className="sandbox-review-all">
                <p className="sandbox-note">{t('sandboxReview.messages.all')} ({trace.allTurns.length})</p>
                <AllTurns turns={trace.allTurns} t={t} />
              </div>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}
