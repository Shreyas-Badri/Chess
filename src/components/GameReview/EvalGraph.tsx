import React, { useMemo } from 'react';
import type { PositionEvaluation } from '../../types/review';
import './GameReview.css';

interface EvalGraphProps {
  evaluations: PositionEvaluation[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
  width?: number;
  height?: number;
}

export const EvalGraph: React.FC<EvalGraphProps> = ({
  evaluations,
  currentPly,
  onSelectPly,
  width = 600,
  height = 90,
}) => {
  const padding = { top: 10, bottom: 10, left: 15, right: 15 };
  const graphWidth = width - padding.left - padding.right;
  const graphHeight = height - padding.top - padding.bottom;
  const midY = padding.top + graphHeight / 2;

  const points = useMemo(() => {
    if (!evaluations || evaluations.length === 0) return [];
    const total = evaluations.length;
    const stepX = total > 1 ? graphWidth / (total - 1) : 0;

    return evaluations.map((item, index) => {
      const x = padding.left + index * stepX;
      let y: number;
      if (item.playedMate !== null) {
        y = item.playedMate > 0 ? padding.top + 2 : padding.top + graphHeight - 2;
      } else {
        const clamped = Math.max(-800, Math.min(800, item.playedEval));
        y = midY - (clamped / 800) * (graphHeight / 2 - 4);
      }
      return { x, y, item, index };
    });
  }, [evaluations, graphWidth, graphHeight, midY, padding.left, padding.top]);

  const linePath = useMemo(() => {
    if (points.length === 0) return '';
    return points.reduce((path, pt, idx) => {
      return idx === 0 ? `M ${pt.x} ${pt.y}` : `${path} L ${pt.x} ${pt.y}`;
    }, '');
  }, [points]);

  if (!evaluations || evaluations.length === 0) {
    return (
      <div className="eval-graph-empty">
        <span>Analysis in progress...</span>
      </div>
    );
  }

  // Active point coordinates: ply 0 has no move dot, ply > 0 maps to index ply - 1
  const currentPoint =
    currentPly > 0
      ? points[Math.min(points.length - 1, currentPly - 1)]
      : null;

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left - padding.left;
    const ratio = Math.max(0, Math.min(1, clickX / graphWidth));
    const targetIdx = Math.round(ratio * (evaluations.length - 1));
    if (targetIdx >= 0 && targetIdx < evaluations.length) {
      onSelectPly(targetIdx + 1);
    }
  };

  return (
    <div className="eval-graph-card">
      <div className="eval-graph-header">
        <span className="eval-graph-title">Advantage Chart</span>
        <span className="eval-graph-info">
          Ply {currentPly} / {evaluations.length}
        </span>
      </div>

      <div className="eval-graph-wrapper">
        <svg
          className="eval-graph-svg"
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          onClick={handleSvgClick}
        >
          {/* Zero evaluation center line */}
          <line
            x1={padding.left}
            y1={midY}
            x2={width - padding.right}
            y2={midY}
            stroke="rgba(255, 255, 255, 0.18)"
            strokeDasharray="3 3"
            strokeWidth="1"
          />

          {/* Advantage path line */}
          <path
            d={linePath}
            fill="none"
            stroke="#81b64c"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Current ply vertical scrubber */}
          {currentPoint && (
            <g>
              <line
                x1={currentPoint.x}
                y1={padding.top}
                x2={currentPoint.x}
                y2={height - padding.bottom}
                stroke="#ffffff"
                strokeWidth="1.5"
                opacity="0.85"
              />
              <circle
                cx={currentPoint.x}
                cy={currentPoint.y}
                r="4.5"
                fill="#81b64c"
                stroke="#ffffff"
                strokeWidth="2"
              />
            </g>
          )}
        </svg>
      </div>
    </div>
  );
};
