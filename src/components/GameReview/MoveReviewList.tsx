import React, { useEffect, useRef } from 'react';
import type { PositionEvaluation, MoveClassification } from '../../types/review';
import {
  Sparkles,
  Check,
  ThumbsUp,
  AlertTriangle,
  HelpCircle,
  XCircle,
} from 'lucide-react';
import './GameReview.css';

interface MoveReviewListProps {
  evaluations: PositionEvaluation[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

export const getClassificationIcon = (classification: MoveClassification) => {
  switch (classification) {
    case 'best':
      return <Sparkles size={13} className="class-icon best" />;
    case 'excellent':
      return <Check size={13} className="class-icon excellent" />;
    case 'good':
      return <ThumbsUp size={13} className="class-icon good" />;
    case 'inaccuracy':
      return <AlertTriangle size={13} className="class-icon inaccuracy" />;
    case 'mistake':
      return <HelpCircle size={13} className="class-icon mistake" />;
    case 'blunder':
      return <XCircle size={13} className="class-icon blunder" />;
    default:
      return null;
  }
};

export const getClassificationBadge = (classification: MoveClassification) => {
  const labels: Record<MoveClassification, string> = {
    best: 'Best',
    excellent: 'Excellent',
    good: 'Good',
    inaccuracy: 'Inaccuracy',
    mistake: 'Mistake',
    blunder: 'Blunder',
  };

  return (
    <span className={`classification-badge ${classification}`}>
      {getClassificationIcon(classification)}
      <span>{labels[classification]}</span>
    </span>
  );
};

export const MoveReviewList: React.FC<MoveReviewListProps> = ({
  evaluations,
  currentPly,
  onSelectPly,
}) => {
  const activeItemRef = useRef<HTMLButtonElement | null>(null);

  // Auto-scroll active move into view
  useEffect(() => {
    if (activeItemRef.current) {
      activeItemRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }
  }, [currentPly]);

  // Group moves into turns (White move + Black move)
  const rows: Array<{
    turnNumber: number;
    white?: PositionEvaluation;
    black?: PositionEvaluation;
    whitePly?: number;
    blackPly?: number;
  }> = [];

  for (let i = 0; i < evaluations.length; i++) {
    const item = evaluations[i];
    const turnIdx = Math.floor(i / 2);
    if (!rows[turnIdx]) {
      rows[turnIdx] = { turnNumber: turnIdx + 1 };
    }
    if (i % 2 === 0) {
      rows[turnIdx].white = item;
      rows[turnIdx].whitePly = i;
    } else {
      rows[turnIdx].black = item;
      rows[turnIdx].blackPly = i;
    }
  }

  const formatScore = (evalScore: number, mate: number | null): string => {
    if (mate !== null) return `M${Math.abs(mate)}`;
    const val = evalScore / 100;
    return val > 0 ? `+${val.toFixed(1)}` : val.toFixed(1);
  };

  return (
    <div className="move-review-list-container">
      <div className="move-review-list-header">
        <span className="col-turn">#</span>
        <span className="col-move">White Move</span>
        <span className="col-move">Black Move</span>
      </div>

      <div className="move-review-list-scroll">
        {/* Starting position row */}
        <button
          type="button"
          ref={currentPly === -1 || currentPly === 0 ? activeItemRef : null}
          className={`startpos-row ${currentPly === 0 ? 'active' : ''}`}
          onClick={() => onSelectPly(0)}
        >
          <span>Start Position</span>
        </button>

        {rows.map((row) => (
          <div key={`turn-${row.turnNumber}`} className="move-review-row">
            <span className="turn-number">{row.turnNumber}.</span>

            {/* White Move Cell */}
            {row.white && row.whitePly !== undefined ? (
              <button
                type="button"
                ref={currentPly === row.whitePly + 1 ? activeItemRef : null}
                className={`move-cell white ${currentPly === row.whitePly + 1 ? 'active' : ''} ${
                  row.white.classification
                }`}
                onClick={() => onSelectPly(row.whitePly! + 1)}
              >
                <span className="move-san">{row.white.san}</span>
                <span className="move-badge">{getClassificationIcon(row.white.classification)}</span>
                <span className="move-eval">
                  {formatScore(row.white.playedEval, row.white.playedMate)}
                </span>
              </button>
            ) : (
              <div className="move-cell-empty" />
            )}

            {/* Black Move Cell */}
            {row.black && row.blackPly !== undefined ? (
              <button
                type="button"
                ref={currentPly === row.blackPly + 1 ? activeItemRef : null}
                className={`move-cell black ${currentPly === row.blackPly + 1 ? 'active' : ''} ${
                  row.black.classification
                }`}
                onClick={() => onSelectPly(row.blackPly! + 1)}
              >
                <span className="move-san">{row.black.san}</span>
                <span className="move-badge">{getClassificationIcon(row.black.classification)}</span>
                <span className="move-eval">
                  {formatScore(row.black.playedEval, row.black.playedMate)}
                </span>
              </button>
            ) : (
              <div className="move-cell-empty" />
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
