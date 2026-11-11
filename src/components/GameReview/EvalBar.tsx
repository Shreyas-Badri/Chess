import React from 'react';
import type { PlayerColor } from '../../types/chess';
import './GameReview.css';

interface EvalBarProps {
  evalScore: number; // in centipawns from White's perspective (+ = White advantage)
  mate: number | null; // e.g. +2 (White mates in 2) or -3 (Black mates in 3)
  orientation: PlayerColor;
  height?: number | string;
}

export const EvalBar: React.FC<EvalBarProps> = ({
  evalScore,
  mate,
  orientation,
  height = '100%',
}) => {
  // Calculate percentage of White's advantage (0 to 100)
  let whitePercent = 50;

  if (mate !== null) {
    whitePercent = mate > 0 ? 100 : 0;
  } else {
    // Sigmoid mapping for smooth, realistic eval bar representation
    const clampedScore = Math.max(-1500, Math.min(1500, evalScore));
    const winProb = 1 / (1 + Math.pow(10, -clampedScore / 400));
    whitePercent = Math.max(5, Math.min(95, winProb * 100));
  }

  // Text label to display
  let scoreText = '0.0';
  if (mate !== null) {
    scoreText = `M${Math.abs(mate)}`;
  } else {
    const pawns = Math.abs(evalScore) / 100;
    const formatted = pawns >= 10 ? pawns.toFixed(0) : pawns.toFixed(1);
    if (evalScore > 0) {
      scoreText = `+${formatted}`;
    } else if (evalScore < 0) {
      scoreText = `-${formatted}`;
    } else {
      scoreText = '0.0';
    }
  }

  // Bar fill height based on orientation
  const isWhiteBottom = orientation === 'w';
  const fillHeight = isWhiteBottom ? `${whitePercent}%` : `${100 - whitePercent}%`;
  const isWhiteWinning = mate !== null ? mate > 0 : evalScore > 0;

  return (
    <div className="eval-bar-container" style={{ height }} title={`Evaluation: ${scoreText}`}>
      <div className="eval-bar-track">
        {/* White evaluation fill */}
        <div
          className={`eval-bar-fill ${isWhiteBottom ? 'from-bottom' : 'from-top'}`}
          style={{ height: fillHeight }}
        />

        {/* Evaluation score label */}
        <div
          className={`eval-bar-label ${isWhiteWinning ? 'white-winning' : 'black-winning'} ${
            isWhiteBottom ? 'orient-white' : 'orient-black'
          }`}
        >
          <span>{scoreText}</span>
        </div>
      </div>
    </div>
  );
};
