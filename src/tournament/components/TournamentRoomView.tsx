import React, { useState } from 'react';
import type { Square } from 'chess.js';
import {
  Crown,
  Trophy,
  Clock,
  CheckCircle2,
  Gift,
  BarChart2,
  Swords,
  ListOrdered,
  Layers,
  Eye,
} from 'lucide-react';
import type { TournamentMatch, TournamentSnapshot } from '../types';
import { formatTournamentStatusLabel } from '../types';
import { TournamentMatchBoard } from './TournamentMatchBoard';
import { TournamentLeaderboard } from './TournamentLeaderboard';
import { TournamentRoundsView } from './TournamentRoundsView';
import { TournamentResultsView } from './TournamentResultsView';

interface TournamentRoomViewProps {
  snapshot: TournamentSnapshot;
  myPlayerId: string;
  serverClockOffsetMs: number;
  busy: boolean;
  onSubmitMove: (params: {
    matchId: string;
    ply: number;
    from: Square;
    to: Square;
    promotion?: string;
    san: string;
    nextFen: string;
    claimResult: string | null;
    claimReason: string | null;
  }) => Promise<void>;
  onResign: (matchId: string) => Promise<void>;
  onOfferDraw: (matchId: string) => Promise<void>;
  onRespondDraw: (matchId: string, accept: boolean) => Promise<void>;
  onClaimTimeout: (matchId: string, insufficientMaterial: boolean) => Promise<void>;
  onClaimDisconnectForfeit: (matchId: string) => Promise<void>;
  onReviewMatch: (match: TournamentMatch) => void;
}

type RoomTab = 'arena' | 'rounds' | 'standings' | 'results';

export const TournamentRoomView: React.FC<TournamentRoomViewProps> = ({
  snapshot,
  myPlayerId,
  serverClockOffsetMs,
  busy,
  onSubmitMove,
  onResign,
  onOfferDraw,
  onRespondDraw,
  onClaimTimeout,
  onClaimDisconnectForfeit,
  onReviewMatch,
}) => {
  const { tournament, rounds, matches, byes, players } = snapshot;
  const playerMap = new Map(players.map((p) => [p.playerId, p]));

  const currentRoundObj = rounds[rounds.length - 1] ?? null;
  const currentRoundMatches = currentRoundObj
    ? matches.filter((m) => m.roundId === currentRoundObj.id)
    : [];
  const currentRoundBye = currentRoundObj
    ? byes.find((b) => b.roundId === currentRoundObj.id)
    : null;

  const myCurrentMatch =
    currentRoundMatches.find(
      (m) => m.whitePlayerId === myPlayerId || m.blackPlayerId === myPlayerId
    ) ?? null;

  const myCurrentBye = currentRoundBye?.playerId === myPlayerId;

  const [tabOverride, setTabOverride] = useState<{
    tab: RoomTab;
    contextKey: string;
  } | null>(null);
  const [watchedMatchId, setWatchedMatchId] = useState<string | null>(null);

  const contextKey = `${tournament.status}:${myCurrentMatch?.id ?? ''}:${
    myCurrentMatch?.status ?? ''
  }`;
  const defaultTab: RoomTab =
    tournament.status === 'completed' ? 'results' : 'arena';
  const activeTab: RoomTab =
    tabOverride && tabOverride.contextKey === contextKey
      ? tabOverride.tab
      : defaultTab;

  const setActiveTab = (tab: RoomTab) => {
    setTabOverride({ tab, contextKey });
  };

  const completedInRound = currentRoundMatches.filter(
    (m) => m.status === 'completed'
  ).length;
  const remainingInRound = currentRoundMatches.length - completedInRound;

  const roundLabel = !currentRoundObj
    ? 'Tournament'
    : currentRoundObj.roundType === 'final'
    ? 'Championship Final'
    : currentRoundObj.roundType === 'playoff'
    ? `Qualification Playoff (Game ${currentRoundObj.roundNumber})`
    : `Round ${currentRoundObj.roundNumber} of ${tournament.totalRounds}`;

  const watchedMatch = watchedMatchId
    ? matches.find((m) => m.id === watchedMatchId) ?? null
    : null;

  const matchToRender =
    watchedMatch ??
    (myCurrentMatch && myCurrentMatch.status === 'in_progress'
      ? myCurrentMatch
      : null);

  const renderArenaContent = () => {
    if (tournament.status === 'completed') {
      return (
        <TournamentResultsView
          snapshot={snapshot}
          myPlayerId={myPlayerId}
          onInspectMatch={(m) => {
            setWatchedMatchId(m.id);
            setActiveTab('arena');
          }}
          onReviewMatch={onReviewMatch}
        />
      );
    }

    if (matchToRender) {
      return (
        <div>
          {watchedMatch && (
            <div className="trn-watching-bar">
              <span>
                <Eye size={14} /> Viewing{' '}
                {playerMap.get(watchedMatch.whitePlayerId)?.displayName ?? 'White'} vs{' '}
                {playerMap.get(watchedMatch.blackPlayerId)?.displayName ?? 'Black'}
              </span>
              <button
                type="button"
                className="trn-mini-btn"
                onClick={() => setWatchedMatchId(null)}
              >
                Back to My View
              </button>
            </div>
          )}
          <TournamentMatchBoard
            key={matchToRender.id}
            snapshot={snapshot}
            match={matchToRender}
            myPlayerId={myPlayerId}
            serverClockOffsetMs={serverClockOffsetMs}
            busy={busy}
            onSubmitMove={onSubmitMove}
            onResign={onResign}
            onOfferDraw={onOfferDraw}
            onRespondDraw={onRespondDraw}
            onClaimTimeout={onClaimTimeout}
            onClaimDisconnectForfeit={onClaimDisconnectForfeit}
            onReviewMatch={onReviewMatch}
          />
        </div>
      );
    }

    // Waiting state after completing match or receiving a bye or sitting out non-finalist in Final/Playoff
    const nextRoundHint =
      currentRoundObj?.roundType === 'swiss' &&
      currentRoundObj.roundNumber < tournament.totalRounds
        ? `before Round ${currentRoundObj.roundNumber + 1} begins`
        : currentRoundObj?.roundType === 'swiss'
        ? 'before Championship Final qualification resolves'
        : 'before the next stage begins';

    return (
      <div className="trn-waiting-workspace">
        <section className="trn-panel-card trn-waiting-status-card">
          {myCurrentBye ? (
            <>
              <div className="trn-waiting-icon bye">
                <Gift size={30} />
              </div>
              <h1>You Received the {roundLabel} Bye (+1.0 pt)</h1>
              <p>
                With an odd number of players, you received this round&apos;s bye and are
                automatically awarded 1 tournament point.
              </p>
            </>
          ) : myCurrentMatch?.status === 'completed' ? (
            <>
              <div className="trn-waiting-icon done">
                <CheckCircle2 size={30} />
              </div>
              <h1>Your match is complete.</h1>
              <p>
                Waiting for the remaining matches to finish {nextRoundHint}.
              </p>
              <div className="trn-completed-match-pill">
                <span>
                  {playerMap.get(myCurrentMatch.whitePlayerId)?.displayName} vs{' '}
                  {playerMap.get(myCurrentMatch.blackPlayerId)?.displayName}
                </span>
                <strong>
                  {myCurrentMatch.result === 'white'
                    ? '1 - 0'
                    : myCurrentMatch.result === 'black'
                    ? '0 - 1'
                    : '½ - ½'}
                </strong>
                {myCurrentMatch.gameState.moves.length > 0 && (
                  <button
                    type="button"
                    className="trn-mini-btn review"
                    onClick={() => onReviewMatch(myCurrentMatch)}
                  >
                    <BarChart2 size={14} /> Review Match
                  </button>
                )}
              </div>
            </>
          ) : tournament.phase === 'final' ? (
            <>
              <div className="trn-waiting-icon final">
                <Crown size={30} />
              </div>
              <h1>Championship Final in Progress</h1>
              <p>
                The top two Swiss qualifiers are competing for the tournament title. You can
                watch the live Championship Final board below!
              </p>
            </>
          ) : (
            <>
              <div className="trn-waiting-icon wait">
                <Clock size={30} />
              </div>
              <h1>{roundLabel} in Progress</h1>
              <p>
                {remainingInRound > 0
                  ? `Waiting for ${remainingInRound} remaining match(es) to finish.`
                  : 'Preparing next pairings...'}
              </p>
            </>
          )}

          {/* Round Completion Progress */}
          <div className="trn-progress-block">
            <div className="trn-progress-labels">
              <span>{roundLabel}</span>
              <span>
                <strong>{completedInRound}</strong> / {currentRoundMatches.length} matches
                completed
              </span>
            </div>
            <div className="trn-progress-track">
              <div
                className="trn-progress-fill"
                style={{
                  width: `${
                    currentRoundMatches.length > 0
                      ? Math.round((completedInRound / currentRoundMatches.length) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>

          {/* Live Ongoing Matches in Current Round */}
          {currentRoundMatches.length > 0 && (
            <div className="trn-ongoing-list">
              <h3>{roundLabel} Boards</h3>
              {currentRoundMatches.map((m) => (
                <div key={m.id} className="trn-ongoing-item">
                  <span>
                    Bd {m.boardNumber}:{' '}
                    <strong>{playerMap.get(m.whitePlayerId)?.displayName}</strong> vs{' '}
                    <strong>{playerMap.get(m.blackPlayerId)?.displayName}</strong>
                  </span>
                  <div className="trn-ongoing-actions">
                    <span className={`trn-score-pill ${m.status}`}>
                      {m.status === 'completed'
                        ? m.result === 'white'
                          ? '1 - 0'
                          : m.result === 'black'
                          ? '0 - 1'
                          : '½ - ½'
                        : 'Ongoing'}
                    </span>
                    {m.status === 'in_progress' && (
                      <button
                        type="button"
                        className="trn-mini-btn"
                        onClick={() => setWatchedMatchId(m.id)}
                      >
                        <Eye size={13} /> Watch
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <TournamentLeaderboard
          snapshot={snapshot}
          myPlayerId={myPlayerId}
          compact={true}
        />
      </div>
    );
  };

  return (
    <main className="trn-room-main">
      {/* Sub-navigation bar */}
      <div className="trn-room-subbar">
        <div className="trn-room-meta-strip">
          <span className={`trn-status-badge status-${tournament.status}`}>
            {formatTournamentStatusLabel(tournament.status)}
          </span>
          <span className="trn-room-meta-title">{tournament.name}</span>
          <span className="trn-room-meta-round">
            {roundLabel} • {completedInRound}/{currentRoundMatches.length} matches done
          </span>
        </div>

        <nav className="trn-room-tabs" aria-label="Tournament views">
          {tournament.status !== 'completed' ? (
            <button
              type="button"
              className={`trn-subtab-btn ${activeTab === 'arena' ? 'active' : ''}`}
              onClick={() => setActiveTab('arena')}
            >
              <Swords size={15} />
              <span>{myCurrentMatch?.status === 'in_progress' ? 'My Match' : 'Arena'}</span>
            </button>
          ) : (
            <button
              type="button"
              className={`trn-subtab-btn ${activeTab === 'results' ? 'active' : ''}`}
              onClick={() => setActiveTab('results')}
            >
              <Trophy size={15} />
              <span>Final Results</span>
            </button>
          )}
          <button
            type="button"
            className={`trn-subtab-btn ${activeTab === 'rounds' ? 'active' : ''}`}
            onClick={() => setActiveTab('rounds')}
          >
            <Layers size={15} />
            <span>Rounds ({rounds.length})</span>
          </button>
          <button
            type="button"
            className={`trn-subtab-btn ${activeTab === 'standings' ? 'active' : ''}`}
            onClick={() => setActiveTab('standings')}
          >
            <ListOrdered size={15} />
            <span>Leaderboard</span>
          </button>
        </nav>
      </div>

      {activeTab === 'arena' && renderArenaContent()}
      {activeTab === 'results' && (
        <TournamentResultsView
          snapshot={snapshot}
          myPlayerId={myPlayerId}
          onInspectMatch={(m) => {
            setWatchedMatchId(m.id);
            setActiveTab('arena');
          }}
          onReviewMatch={onReviewMatch}
        />
      )}
      {activeTab === 'rounds' && (
        <TournamentRoundsView
          snapshot={snapshot}
          myPlayerId={myPlayerId}
          onInspectMatch={(m) => {
            setWatchedMatchId(m.id);
            setActiveTab('arena');
          }}
          onReviewMatch={onReviewMatch}
        />
      )}
      {activeTab === 'standings' && (
        <TournamentLeaderboard snapshot={snapshot} myPlayerId={myPlayerId} />
      )}
    </main>
  );
};
