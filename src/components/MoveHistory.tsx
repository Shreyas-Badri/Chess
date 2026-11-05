import React, { useEffect, useRef } from 'react';
import type { Move } from 'chess.js';
import {
  ChevronsLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
} from 'lucide-react';
import './MoveHistory.css';

interface MoveHistoryProps {
  history: Move[];
  currentPly: number;
  onSelectMove: (ply: number) => void;
  onFirstMove: () => void;
  onPrevMove: () => void;
  onNextMove: () => void;
  onLastMove: () => void;
}

export const MoveHistory: React.FC<MoveHistoryProps> = ({
  history,
  currentPly,
  onSelectMove,
  onFirstMove,
  onPrevMove,
  onNextMove,
  onLastMove,
}) => {
  const activeMoveRef = useRef<HTMLSpanElement>(null);

  // Group moves into pairs (White move, Black move)
  const movePairs: {
    num: number;
    white: { san: string; ply: number };
    black?: { san: string; ply: number };
  }[] = [];

  for (let i = 0; i < history.length; i += 2) {
    movePairs.push({
      num: Math.floor(i / 2) + 1,
      white: { san: history[i].san, ply: i + 1 },
      black: history[i + 1] ? { san: history[i + 1].san, ply: i + 2 } : undefined,
    });
  }

  // Scroll active move into view smoothly
  useEffect(() => {
    activeMoveRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [currentPly]);

  const isLive = currentPly === history.length;

  return (
    <div className="move-history-panel">
      {/* Header */}
      <div className="move-history-header">
        <span>Moves</span>
        <div className="header-status-group">
          {history.length > 0 && (
            <button
              type="button"
              className={`live-indicator ${isLive ? 'live' : 'review'}`}
              onClick={onLastMove}
              title={isLive ? 'Viewing live game' : 'Click to jump to live move'}
            >
              {isLive ? '● LIVE' : '◀ REVIEW'}
            </button>
          )}
          <span className="move-history-count">{history.length} ply</span>
        </div>
      </div>

      {/* Move list */}
      <div className="move-history-list">
        {movePairs.length === 0 ? (
          <div className="move-history-empty">Game in progress. No moves made yet.</div>
        ) : (
          movePairs.map((pair) => {
            const isWhiteActive = currentPly === pair.white.ply;
            const isBlackActive = pair.black ? currentPly === pair.black.ply : false;

            return (
              <div key={pair.num} className="move-row">
                <span className="move-num">{pair.num}.</span>
                <span
                  ref={isWhiteActive ? activeMoveRef : null}
                  className={`move-san ${isWhiteActive ? 'active' : ''}`}
                  onClick={() => onSelectMove(pair.white.ply)}
                  title={`View move ${pair.num}. ${pair.white.san}`}
                >
                  {pair.white.san}
                </span>
                {pair.black ? (
                  <span
                    ref={isBlackActive ? activeMoveRef : null}
                    className={`move-san ${isBlackActive ? 'active' : ''}`}
                    onClick={() => onSelectMove(pair.black!.ply)}
                    title={`View move ${pair.num}... ${pair.black.san}`}
                  >
                    {pair.black.san}
                  </span>
                ) : (
                  <span className="move-san" style={{ cursor: 'default' }} />
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Navigation Toolbar */}
      <div className="move-history-nav">
        <div className="nav-buttons-group">
          <button
            type="button"
            className="nav-btn"
            onClick={onFirstMove}
            disabled={currentPly === 0}
            title="First Move (Start)"
          >
            <ChevronsLeft size={16} />
          </button>
          <button
            type="button"
            className="nav-btn"
            onClick={onPrevMove}
            disabled={currentPly === 0}
            title="Previous Move (Left Arrow)"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="nav-btn"
            onClick={onNextMove}
            disabled={currentPly >= history.length}
            title="Next Move (Right Arrow)"
          >
            <ChevronRight size={16} />
          </button>
          <button
            type="button"
            className="nav-btn"
            onClick={onLastMove}
            disabled={currentPly >= history.length}
            title="Current Move (Live Game)"
          >
            <ChevronsRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
};
