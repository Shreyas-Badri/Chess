import React, { useEffect } from 'react';
import type { PlayerColor } from '../types/chess';
import { ChessPiece } from './ChessPieces';
import './PromotionModal.css';

interface PromotionModalProps {
  color: PlayerColor;
  onSelect: (piece: 'q' | 'r' | 'b' | 'n') => void;
  onCancel: () => void;
}

export const PromotionModal: React.FC<PromotionModalProps> = ({ color, onSelect, onCancel }) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      } else if (e.key === 'q' || e.key === 'Q') {
        onSelect('q');
      } else if (e.key === 'r' || e.key === 'R') {
        onSelect('r');
      } else if (e.key === 'b' || e.key === 'B') {
        onSelect('b');
      } else if (e.key === 'n' || e.key === 'N') {
        onSelect('n');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onSelect, onCancel]);

  const pieces: { type: 'q' | 'r' | 'b' | 'n'; label: string }[] = [
    { type: 'q', label: 'Queen' },
    { type: 'r', label: 'Rook' },
    { type: 'b', label: 'Bishop' },
    { type: 'n', label: 'Knight' },
  ];

  return (
    <div className="modal-backdrop" onClick={onCancel} role="dialog" aria-modal="true">
      <div className="promotion-modal" onClick={(e) => e.stopPropagation()}>
        <h3 className="promotion-title">Pawn Promotion</h3>
        <p className="promotion-subtitle">Choose a piece to promote your pawn to:</p>

        <div className="promotion-piece-grid">
          {pieces.map((p) => (
            <button
              key={p.type}
              type="button"
              className="promotion-piece-btn"
              onClick={() => onSelect(p.type)}
            >
              <div className="piece-svg-container">
                <ChessPiece type={p.type} color={color} />
              </div>
              <span className="promotion-piece-label">{p.label}</span>
            </button>
          ))}
        </div>

        <button type="button" className="promotion-cancel-btn" onClick={onCancel}>
          Cancel Move (Esc)
        </button>
      </div>
    </div>
  );
};
