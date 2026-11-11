import React, { useEffect, useRef } from 'react';
import type { PositionEvaluation, MoveClassification } from '../../types/review';
import { ThumbsUp, Check, BookOpen } from 'lucide-react';
import './GameReview.css';

interface MoveReviewListProps {
  evaluations: PositionEvaluation[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

/**
 * Returns the colourful circular emblem for each move classification:
 * - Brilliant: '!!' (cyan circle)
 * - Great: '!' (blue circle)
 * - Best: '★' (green circle with star)
 * - Excellent: '👍' (green circle with thumbs up)
 * - Good: '✓' (olive/light-green circle with check mark)
 * - Book: '📖' (tan/brown circle with book)
 * - Inaccuracy: '?!' (yellow circle with ?!)
 * - Mistake: '?' (orange circle with ?)
 * - Blunder: '??' (red circle with ??)
 * - Miss: '✕' (crimson circle with X)
 */
export const getClassificationIcon = (classification: MoveClassification) => {
  switch (classification) {
    case 'brilliant':
      return <span className="symbol-circle brilliant" title="Brilliant (!!)">!!</span>;
    case 'great':
      return <span className="symbol-circle great" title="Great (!)">!</span>;
    case 'best':
      return <span className="symbol-circle best" title="Best Move (★)">★</span>;
    case 'excellent':
      return (
        <span className="symbol-circle excellent" title="Excellent (👍)">
          <ThumbsUp size={10} strokeWidth={2.5} />
        </span>
      );
    case 'good':
      return (
        <span className="symbol-circle good" title="Good (✓)">
          <Check size={11} strokeWidth={3} />
        </span>
      );
    case 'book':
      return (
        <span className="symbol-circle book" title="Book Move (📖)">
          <BookOpen size={10} strokeWidth={2.5} />
        </span>
      );
    case 'inaccuracy':
      return <span className="symbol-circle inaccuracy" title="Inaccuracy (?!)">?!</span>;
    case 'mistake':
      return <span className="symbol-circle mistake" title="Mistake (?)">?</span>;
    case 'blunder':
      return <span className="symbol-circle blunder" title="Blunder (??)">??</span>;
    case 'miss':
      return <span className="symbol-circle miss" title="Missed Win (✕)">✕</span>;
    default:
      return null;
  }
};

export const getClassificationBadge = (classification: MoveClassification) => {
  const labels: Record<MoveClassification, string> = {
    brilliant: 'Brilliant',
    great: 'Great Move',
    best: 'Best',
    excellent: 'Excellent',
    good: 'Good',
    book: 'Book Move',
    inaccuracy: 'Inaccuracy',
    mistake: 'Mistake',
    blunder: 'Blunder',
    miss: 'Missed Win',
  };

  return (
    <span className={`classification-badge ${classification}`}>
      {getClassificationIcon(classification)}
      <span className="badge-text">{labels[classification]}</span>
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
    <div className="move-review-card">
      <div className="move-table-header">
        <span className="col-num">#</span>
        <span className="col-player">White</span>
        <span className="col-player">Black</span>
      </div>

      <div className="move-table-scroll">
        {/* Starting position row */}
        <button
          type="button"
          ref={currentPly === 0 ? activeItemRef : null}
          className={`startpos-btn ${currentPly === 0 ? 'active' : ''}`}
          onClick={() => onSelectPly(0)}
        >
          <span>Start Position</span>
        </button>

        {rows.map((row) => (
          <div key={`turn-${row.turnNumber}`} className="move-table-row">
            <span className="row-turn-num">{row.turnNumber}.</span>

            {/* White Move Cell */}
            {row.white && row.whitePly !== undefined ? (
              <button
                type="button"
                ref={currentPly === row.whitePly + 1 ? activeItemRef : null}
                className={`cell-move-btn ${currentPly === row.whitePly + 1 ? 'active' : ''}`}
                onClick={() => onSelectPly(row.whitePly! + 1)}
              >
                <span className="cell-san">{row.white.san}</span>
                <div className="cell-right">
                  {getClassificationIcon(row.white.classification)}
                  <span className="cell-eval">
                    {formatScore(row.white.playedEval, row.white.playedMate)}
                  </span>
                </div>
              </button>
            ) : (
              <div className="cell-empty" />
            )}

            {/* Black Move Cell */}
            {row.black && row.blackPly !== undefined ? (
              <button
                type="button"
                ref={currentPly === row.blackPly + 1 ? activeItemRef : null}
                className={`cell-move-btn ${currentPly === row.blackPly + 1 ? 'active' : ''}`}
                onClick={() => onSelectPly(row.blackPly! + 1)}
              >
                <span className="cell-san">{row.black.san}</span>
                <div className="cell-right">
                  {getClassificationIcon(row.black.classification)}
                  <span className="cell-eval">
                    {formatScore(row.black.playedEval, row.black.playedMate)}
                  </span>
                </div>
              </button>
            ) : (
              <div className="cell-empty" />
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
