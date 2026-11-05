import React, { useEffect, useRef } from 'react';
import type { Move } from 'chess.js';
import './MoveHistory.css';

interface MoveHistoryProps {
  history: Move[];
}

export const MoveHistory: React.FC<MoveHistoryProps> = ({ history }) => {
  const listEndRef = useRef<HTMLDivElement>(null);

  // Group moves into pairs (White move, Black move)
  const movePairs: { num: number; white: string; black?: string }[] = [];
  for (let i = 0; i < history.length; i += 2) {
    movePairs.push({
      num: Math.floor(i / 2) + 1,
      white: history[i].san,
      black: history[i + 1]?.san,
    });
  }

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history.length]);

  return (
    <div className="move-history-panel">
      <div className="move-history-header">
        <span>Moves</span>
        <span className="move-history-count">{history.length} ply</span>
      </div>

      <div className="move-history-list">
        {movePairs.length === 0 ? (
          <div className="move-history-empty">Game in progress. No moves made yet.</div>
        ) : (
          movePairs.map((pair, idx) => {
            const isLastWhite = idx === movePairs.length - 1 && !pair.black;
            const isLastBlack = idx === movePairs.length - 1 && !!pair.black;

            return (
              <div key={pair.num} className="move-row">
                <span className="move-num">{pair.num}.</span>
                <span className={`move-san ${isLastWhite ? 'active' : ''}`}>{pair.white}</span>
                <span className={`move-san ${isLastBlack ? 'active' : ''}`}>
                  {pair.black || ''}
                </span>
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>
    </div>
  );
};
