import React from 'react';
import type { PlayerColor, CapturedPieces } from '../types/chess';
import { ChessPiece } from './ChessPieces';
import './PlayerCard.css';

interface PlayerCardProps {
  color: PlayerColor;
  name: string;
  isTurn: boolean;
  timeDisplay: string;
  isLowTime: boolean;
  isUnlimited: boolean;
  captured: CapturedPieces;
  advantage: { color: PlayerColor | null; points: number };
}

export const PlayerCard: React.FC<PlayerCardProps> = ({
  color,
  name,
  isTurn,
  timeDisplay,
  isLowTime,
  isUnlimited,
  captured,
  advantage,
}) => {
  const isWhite = color === 'w';

  // Opponent color's pieces are the ones this player captured
  const capturedOpponentPieces = isWhite ? captured.b : captured.w;
  const capturedColor = isWhite ? 'b' : 'w';

  // Does this player currently have material advantage?
  const hasAdvantage = advantage.color === color && advantage.points > 0;

  // Pieces to display in order: Queen, Rook, Bishop, Knight, Pawn
  const pieceTypes: ('q' | 'r' | 'b' | 'n' | 'p')[] = ['q', 'r', 'b', 'n', 'p'];

  return (
    <div className={`player-card ${isTurn ? 'active-turn' : ''}`}>
      <div className="player-info-section">
        <div className={`player-avatar ${isWhite ? 'white' : 'black'}`}>
          {isWhite ? 'W' : 'B'}
        </div>

        <div className="player-details">
          <div className="player-name-row">
            <span className="player-name">{name}</span>
            {isTurn && <span className="turn-pill">Turn</span>}
          </div>

          <div className="captured-pieces-tray">
            {pieceTypes.map((type) => {
              const count = capturedOpponentPieces[type];
              if (count <= 0) return null;
              return Array.from({ length: count }).map((_, i) => (
                <span key={`${type}-${i}`} className="captured-piece-mini">
                  <ChessPiece type={type} color={capturedColor} />
                </span>
              ));
            })}
            {hasAdvantage && <span className="material-advantage">+{advantage.points}</span>}
          </div>
        </div>
      </div>

      <div
        className={`player-clock ${isTurn ? 'active' : ''} ${isLowTime && isTurn ? 'low-time' : ''} ${
          isUnlimited ? 'unlimited' : ''
        }`}
      >
        {timeDisplay}
      </div>
    </div>
  );
};
