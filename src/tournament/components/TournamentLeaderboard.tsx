import React from 'react';
import { Trophy, Award } from 'lucide-react';
import type { TournamentSnapshot } from '../types';

interface TournamentLeaderboardProps {
  snapshot: TournamentSnapshot;
  myPlayerId: string;
  compact?: boolean;
}

export const TournamentLeaderboard: React.FC<TournamentLeaderboardProps> = ({
  snapshot,
  myPlayerId,
  compact = false,
}) => {
  const { tournament, standings } = snapshot;

  const isCompleted = tournament.status === 'completed';
  const swissFinished =
    tournament.phase === 'playoff' ||
    tournament.phase === 'final' ||
    tournament.phase === 'completed';

  const heading = isCompleted
    ? 'Final Tournament Standings'
    : swissFinished
    ? 'Final Swiss Standings'
    : 'Current Standings';

  const sorted = [...standings].sort((a, b) => {
    if (isCompleted) {
      const rA = a.finalRank ?? a.rank + 100;
      const rB = b.finalRank ?? b.rank + 100;
      if (rA !== rB) return rA - rB;
    }
    return a.rank - b.rank;
  });

  return (
    <section className="trn-panel-card trn-leaderboard-card">
      <div className="trn-section-header">
        <div className="trn-section-title">
          <Trophy size={17} />
          <h2>{heading}</h2>
        </div>
        <span className="trn-tiebreak-hint">
          Order: Points → Buchholz → Head-to-Head → Playoff
        </span>
      </div>

      <div className="trn-table-scroll">
        <table className="trn-standings-table">
          <caption className="visually-hidden">{heading}</caption>
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">Player</th>
              <th scope="col" className="num">Pts</th>
              {!compact && <th scope="col" className="num">MP</th>}
              <th scope="col" className="num">W</th>
              <th scope="col" className="num">D</th>
              <th scope="col" className="num">L</th>
              <th scope="col" className="num">Bye</th>
              <th scope="col" className="num">BH</th>
              {!compact && <th scope="col" className="num">W/B</th>}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => {
              const displayRank = isCompleted && row.finalRank ? row.finalRank : row.rank;
              const isChamp = tournament.championPlayerId === row.playerId;
              const isRunner = tournament.runnerUpPlayerId === row.playerId;
              const isTopTwoSwiss = swissFinished && !isCompleted && row.rank <= 2;
              const isMe = row.playerId === myPlayerId;

              return (
                <tr
                  key={row.playerId}
                  className={`${isMe ? 'is-me' : ''} ${isChamp ? 'is-champion' : ''} ${
                    isRunner ? 'is-runnerup' : ''
                  }`}
                >
                  <td className="rank-cell">
                    <span className={`trn-rank-pill rank-${displayRank <= 3 ? displayRank : 'other'}`}>
                      {displayRank}
                    </span>
                  </td>
                  <td className="player-cell">
                    <span className="trn-lb-name">{row.displayName}</span>
                    {isMe && <span className="trn-tag you">You</span>}
                    {isChamp && (
                      <span className="trn-tag champion">
                        <Trophy size={11} /> Champion
                      </span>
                    )}
                    {isRunner && (
                      <span className="trn-tag finalist">
                        <Award size={11} /> Runner-up
                      </span>
                    )}
                    {isTopTwoSwiss && (
                      <span className="trn-tag finalist">Top 2</span>
                    )}
                  </td>
                  <td className="num pts-cell">{row.points}</td>
                  {!compact && <td className="num">{row.matchesPlayed}</td>}
                  <td className="num">{row.wins}</td>
                  <td className="num">{row.draws}</td>
                  <td className="num">{row.losses}</td>
                  <td className="num">{row.byes}</td>
                  <td className="num">{row.buchholz}</td>
                  {!compact && (
                    <td className="num">
                      {row.whiteGames}/{row.blackGames}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
