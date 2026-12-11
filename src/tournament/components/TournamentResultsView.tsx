import React from 'react';
import { Trophy, Award, Users, Layers, BarChart2 } from 'lucide-react';
import type { TournamentMatch, TournamentSnapshot } from '../types';
import { TournamentLeaderboard } from './TournamentLeaderboard';
import { TournamentRoundsView } from './TournamentRoundsView';

interface TournamentResultsViewProps {
  snapshot: TournamentSnapshot;
  myPlayerId: string;
  onInspectMatch: (match: TournamentMatch) => void;
  onReviewMatch: (match: TournamentMatch) => void;
}

export const TournamentResultsView: React.FC<TournamentResultsViewProps> = ({
  snapshot,
  myPlayerId,
  onInspectMatch,
  onReviewMatch,
}) => {
  const { tournament, players, matches } = snapshot;
  const activePlayers = players.filter((p) => p.status === 'active');
  const champion = activePlayers.find(
    (p) => p.playerId === tournament.championPlayerId
  );
  const runnerUp = activePlayers.find(
    (p) => p.playerId === tournament.runnerUpPlayerId
  );

  const finalMatches = matches
    .filter((m) => m.matchType === 'final')
    .sort((a, b) => a.tiebreakAttempt - b.tiebreakAttempt);
  const decisiveFinal = finalMatches[finalMatches.length - 1];

  return (
    <div className="trn-results-layout">
      {/* Podium & Championship Final Card */}
      <section className="trn-podium-banner">
        <div className="trn-podium-crown">
          <Trophy size={36} />
        </div>
        <h1>{tournament.name} — Complete</h1>
        <p className="trn-podium-subtitle">
          Championship Final Decided • Official Tournament Results Recorded
        </p>

        <div className="trn-podium-cards">
          <div className="trn-podium-slot champion">
            <span className="trn-podium-rank">🏆 Tournament Champion</span>
            <strong className="trn-podium-name">
              {champion?.displayName ?? 'Champion'}
            </strong>
          </div>

          <div className="trn-podium-slot runnerup">
            <span className="trn-podium-rank">
              <Award size={15} /> Runner-Up
            </span>
            <strong className="trn-podium-name">
              {runnerUp?.displayName ?? 'Runner-Up'}
            </strong>
          </div>
        </div>

        <div className="trn-podium-meta-row">
          <span>
            <Users size={14} /> {activePlayers.length} Participants
          </span>
          <span>•</span>
          <span>
            <Layers size={14} /> {tournament.totalRounds} Swiss Rounds + Final
          </span>
          {decisiveFinal && (
            <>
              <span>•</span>
              <span>
                Final Result:{' '}
                <strong>
                  {decisiveFinal.result === 'white'
                    ? '1 - 0'
                    : decisiveFinal.result === 'black'
                    ? '0 - 1'
                    : '½ - ½'}
                </strong>{' '}
                ({decisiveFinal.resultReason?.replace(/_/g, ' ')})
              </span>
            </>
          )}
        </div>

        {decisiveFinal && decisiveFinal.gameState.moves.length > 0 && (
          <button
            type="button"
            className="trn-primary-btn trn-review-final-btn"
            onClick={() => onReviewMatch(decisiveFinal)}
          >
            <BarChart2 size={16} />
            <span>Review Championship Final</span>
          </button>
        )}
      </section>

      <TournamentLeaderboard snapshot={snapshot} myPlayerId={myPlayerId} />

      <div className="trn-results-history">
        <h2 className="trn-subsection-heading">All Rounds & Individual Matches</h2>
        <TournamentRoundsView
          snapshot={snapshot}
          myPlayerId={myPlayerId}
          onInspectMatch={onInspectMatch}
          onReviewMatch={onReviewMatch}
        />
      </div>
    </div>
  );
};
