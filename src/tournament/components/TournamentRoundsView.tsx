import React from 'react';
import { BarChart2, Crown, Eye, Gift, Swords, CheckCircle2, Clock } from 'lucide-react';
import type { TournamentMatch, TournamentSnapshot } from '../types';

interface TournamentRoundsViewProps {
  snapshot: TournamentSnapshot;
  myPlayerId: string;
  onInspectMatch: (match: TournamentMatch) => void;
  onReviewMatch: (match: TournamentMatch) => void;
}

export const TournamentRoundsView: React.FC<TournamentRoundsViewProps> = ({
  snapshot,
  myPlayerId,
  onInspectMatch,
  onReviewMatch,
}) => {
  const { rounds, matches, byes, players } = snapshot;
  const playerMap = new Map(players.map((p) => [p.playerId, p]));

  const formatResult = (m: TournamentMatch) => {
    if (m.status !== 'completed') return 'Live';
    if (m.result === 'white') return '1 - 0';
    if (m.result === 'black') return '0 - 1';
    return '½ - ½';
  };

  return (
    <div className="trn-rounds-stack">
      {[...rounds].reverse().map((round) => {
        const roundMatches = matches
          .filter((m) => m.roundId === round.id)
          .sort((a, b) => a.boardNumber - b.boardNumber);
        const completedCount = roundMatches.filter((m) => m.status === 'completed').length;
        const roundBye = byes.find((b) => b.roundId === round.id);
        const byePlayer = roundBye ? playerMap.get(roundBye.playerId) : null;

        const roundTitle =
          round.roundType === 'final'
            ? round.roundNumber > 1
              ? `Championship Final — Tiebreak Game ${round.roundNumber}`
              : 'Championship Final'
            : round.roundType === 'playoff'
            ? `Qualification Playoff — Game ${round.roundNumber}`
            : `Swiss Round ${round.roundNumber} of ${snapshot.tournament.totalRounds}`;

        return (
          <section
            key={round.id}
            className={`trn-panel-card trn-round-card ${
              round.roundType === 'final' ? 'is-final-round' : ''
            }`}
          >
            <div className="trn-round-header">
              <div className="trn-round-title-group">
                {round.roundType === 'final' ? (
                  <Crown size={18} className="trn-gold-icon" />
                ) : (
                  <Swords size={18} />
                )}
                <h3>{roundTitle}</h3>
              </div>
              <div className="trn-round-meta">
                <span className="trn-round-progress-text">
                  {completedCount} / {roundMatches.length} matches completed
                </span>
                <span className={`trn-round-status ${round.status}`}>
                  {round.status === 'completed' ? (
                    <>
                      <CheckCircle2 size={13} /> Round Completed
                    </>
                  ) : (
                    <>
                      <Clock size={13} /> In Progress
                    </>
                  )}
                </span>
              </div>
            </div>

            {byePlayer && (
              <div className="trn-bye-banner">
                <Gift size={15} />
                <span>
                  <strong>{byePlayer.displayName}</strong>
                  {byePlayer.playerId === myPlayerId ? ' (You)' : ''} received the Round{' '}
                  {round.roundNumber} Bye (+1.0 pt)
                </span>
              </div>
            )}

            <div className="trn-matches-list">
              {roundMatches.map((m) => {
                const white = playerMap.get(m.whitePlayerId);
                const black = playerMap.get(m.blackPlayerId);
                const isMine =
                  m.whitePlayerId === myPlayerId || m.blackPlayerId === myPlayerId;

                return (
                  <div
                    key={m.id}
                    className={`trn-match-row ${isMine ? 'is-mine' : ''} ${
                      m.matchType === 'final' ? 'is-final' : ''
                    }`}
                  >
                    <div className="trn-match-board-num">Bd {m.boardNumber}</div>
                    <div className="trn-match-pair">
                      <span
                        className={`trn-side white ${
                          m.result === 'white' ? 'winner' : ''
                        }`}
                      >
                        <span className="trn-color-dot white" />
                        {white?.displayName ?? 'White'}
                        {m.whitePlayerId === myPlayerId && ' (You)'}
                      </span>
                      <span className="trn-vs">vs</span>
                      <span
                        className={`trn-side black ${
                          m.result === 'black' ? 'winner' : ''
                        }`}
                      >
                        <span className="trn-color-dot black" />
                        {black?.displayName ?? 'Black'}
                        {m.blackPlayerId === myPlayerId && ' (You)'}
                      </span>
                    </div>
                    <div className="trn-match-result-col">
                      <span className={`trn-score-pill ${m.status}`}>
                        {formatResult(m)}
                      </span>
                      {m.resultReason && (
                        <span className="trn-reason-label">
                          {m.resultReason.replace(/_/g, ' ')}
                        </span>
                      )}
                    </div>
                    <div className="trn-match-actions-col">
                      {m.status === 'completed' ? (
                        <button
                          type="button"
                          className="trn-mini-btn review"
                          onClick={() => onReviewMatch(m)}
                          disabled={m.gameState.moves.length === 0}
                          title={
                            m.gameState.moves.length === 0
                              ? 'No moves played in this game'
                              : 'Analyze match in Game Review'
                          }
                        >
                          <BarChart2 size={14} />
                          <span>Review</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="trn-mini-btn"
                          onClick={() => onInspectMatch(m)}
                        >
                          <Eye size={14} />
                          <span>{isMine ? 'Open Board' : 'Watch'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
};
