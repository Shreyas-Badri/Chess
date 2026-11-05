import React, { useEffect } from 'react';
import confetti from 'canvas-confetti';
import type { GameOverState } from '../types/chess';
import { Trophy, Scale } from 'lucide-react';
import './GameOverModal.css';

interface GameOverModalProps {
  gameOver: GameOverState;
  onRematch: () => void;
  onChangeSettings: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  gameOver,
  onRematch,
  onChangeSettings,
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

        <div className="gameover-actions">
          <button type="button" className="gameover-btn secondary" onClick={onChangeSettings}>
            Change Rules / Mode
          </button>
          <button type="button" className="gameover-btn primary" onClick={onRematch}>
            Play Again
          </button>
        </div>
      </div>
    </div>
  );
};
