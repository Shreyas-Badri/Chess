import React, { useEffect } from 'react';
import confetti from 'canvas-confetti';
import type { GameOverState } from '../types/chess';
import { Trophy, Scale, Check, Clock, RefreshCw, BarChart2 } from 'lucide-react';
import './GameOverModal.css';

interface GameOverModalProps {
  gameOver: GameOverState;
  onRematch: () => void;
  onChangeSettings: () => void;
  rematchRequested?: boolean;
  incomingRematch?: boolean;
  onAcceptRematch?: () => void;
  onDeclineRematch?: () => void;
  isMultiplayer?: boolean;
  onReviewGame?: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  gameOver,
  onRematch,
  onChangeSettings,
  rematchRequested = false,
  incomingRematch = false,
  onAcceptRematch,
  onDeclineRematch,
  isMultiplayer = false,
  onReviewGame,
}) => {
  const isDraw = gameOver.winner === 'draw';
  const isWinner = gameOver.winner === 'w' || gameOver.winner === 'b';

  useEffect(() => {
    if (isWinner) {
      try {
        confetti({
          particleCount: 75,
          spread: 70,
          origin: { y: 0.6 },
        });
      } catch (err) {
        console.error('Confetti trigger error:', err);
      }
    }
  }, [isWinner]);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="gameover-modal" onClick={(e) => e.stopPropagation()}>
        <div className={`gameover-badge ${isDraw ? 'draw' : 'win'}`}>
          {isDraw ? <Scale size={32} /> : <Trophy size={32} />}
        </div>

        <h2 className="gameover-title">
          {isDraw
            ? 'Game Drawn'
            : `${gameOver.winner === 'w' ? 'White' : 'Black'} Won!`}
        </h2>

        <p className="gameover-reason">{gameOver.message}</p>

        {/* Incoming Rematch Banner in Multiplayer */}
        {isMultiplayer && incomingRematch && (
          <div className="rematch-incoming-banner">
            <RefreshCw size={16} className="spin-icon" />
            <span>Opponent offered a rematch with swapped colors!</span>
          </div>
        )}

        {/* Review Game Button */}
        {onReviewGame && (
          <button
            type="button"
            className="gameover-btn review-btn"
            onClick={onReviewGame}
          >
            <BarChart2 size={16} />
            <span>Review Game</span>
          </button>
        )}

        <div className="gameover-actions">
          <button type="button" className="gameover-btn secondary" onClick={onChangeSettings}>
            {isMultiplayer ? 'Leave to Lobby' : 'Change Rules / Mode'}
          </button>

          {isMultiplayer && incomingRematch ? (
            <button
              type="button"
              className="gameover-btn primary accept-rematch-btn"
              onClick={onAcceptRematch || onRematch}
            >
              <Check size={16} />
              <span>Accept Rematch</span>
            </button>
          ) : (
            <button
              type="button"
              className={`gameover-btn primary ${rematchRequested ? 'waiting-rematch' : ''}`}
              onClick={onRematch}
              disabled={rematchRequested}
            >
              {rematchRequested ? (
                <>
                  <Clock size={16} className="spin-icon" />
                  <span>Waiting for Opponent...</span>
                </>
              ) : (
                <span>{isMultiplayer ? 'Play Again (Swap Colors)' : 'Play Again'}</span>
              )}
            </button>
          )}
        </div>

        {isMultiplayer && incomingRematch && onDeclineRematch && (
          <button
            type="button"
            className="decline-rematch-link"
            onClick={onDeclineRematch}
          >
            Decline Rematch
          </button>
        )}
      </div>
    </div>
  );
};
