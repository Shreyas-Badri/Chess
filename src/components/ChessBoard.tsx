import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import type { Square, PieceSymbol, Color, Move } from 'chess.js';
import type { PlayerColor } from '../types/chess';
import { ChessPiece } from './ChessPieces';
import './ChessBoard.css';

interface ArrowAnnotation {
  from: Square;
  to: Square;
}

interface MarkerAnnotation {
  square: Square;
}

export interface ReviewArrow {
  from: Square;
  to: Square;
  color?: string;
  opacity?: number;
}

export interface ReviewHighlight {
  square: Square;
  color?: string;
  className?: string;
}

export interface ChessBoardProps {
  fen: string;
  orientation: PlayerColor;
  selectedSquare: Square | null;
  validMoves: Move[];
  lastMove: { from: Square; to: Square } | null;
  checkSquare: Square | null;
  onSquareClick: (square: Square) => void;
  onPieceDrop: (from: Square, to: Square) => void;
  premove?: { from: Square; to: Square } | null;
  premoves?: Array<{ from: Square; to: Square }>;
  premoveStartSquare?: Square | null;
  onPremoveCancel?: () => void;
  reviewArrows?: ReviewArrow[];
  reviewHighlights?: ReviewHighlight[];
}

const getSquareFromPoint = (clientX: number, clientY: number): Square | null => {
  const el = document.elementFromPoint(clientX, clientY);
  const sq = el?.closest('[data-square]')?.getAttribute('data-square');
  return (sq as Square) || null;
};

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  orientation,
  selectedSquare,
  validMoves,
  lastMove,
  checkSquare,
  onSquareClick,
  onPieceDrop,
  premove = null,
  premoves,
  premoveStartSquare = null,
  onPremoveCancel,
  reviewArrows = [],
  reviewHighlights = [],
}) => {
  const [draggedSquare, setDraggedSquare] = useState<Square | null>(null);
  const [dragOverSquare, setDragOverSquare] = useState<Square | null>(null);

  // Right-click Annotations: Arrows and Circle Markers
  const [arrows, setArrows] = useState<ArrowAnnotation[]>([]);
  const [markers, setMarkers] = useState<MarkerAnnotation[]>([]);
  const [rightDragStart, setRightDragStart] = useState<Square | null>(null);
  const [rightDragHover, setRightDragHover] = useState<Square | null>(null);

  const rightDragStartRef = useRef<Square | null>(null);
  const rightDragHoverRef = useRef<Square | null>(null);
  const wasRightDraggingRef = useRef(false);

  // Clear arrows and markers when position changes
  useEffect(() => {
    setArrows([]);
    setMarkers([]);
    rightDragStartRef.current = null;
    rightDragHoverRef.current = null;
    setRightDragStart(null);
    setRightDragHover(null);
  }, [fen]);

  // Global mousemove and mouseup tracking for robust right-click arrow & marker drawing
  useEffect(() => {
    const handleWindowMouseMove = (e: MouseEvent) => {
      if (!rightDragStartRef.current) return;
      const hoverSq = getSquareFromPoint(e.clientX, e.clientY);
      if (hoverSq) {
        if (hoverSq !== rightDragHoverRef.current) {
          rightDragHoverRef.current = hoverSq;
          setRightDragHover(hoverSq);
        }
      } else {
        if (rightDragHoverRef.current !== null) {
          rightDragHoverRef.current = null;
          setRightDragHover(null);
        }
      }
    };

    const handleWindowMouseUp = (e: MouseEvent) => {
      if (e.button === 2 && rightDragStartRef.current) {
        e.preventDefault();
        wasRightDraggingRef.current = true;
        setTimeout(() => {
          wasRightDraggingRef.current = false;
        }, 150);

        const startSquare = rightDragStartRef.current;
        const endSquare = getSquareFromPoint(e.clientX, e.clientY) || rightDragHoverRef.current;

        if (endSquare) {
          if (startSquare === endSquare) {
            // Toggle square circle marker
            setMarkers((prev) => {
              const exists = prev.some((m) => m.square === endSquare);
              if (exists) return prev.filter((m) => m.square !== endSquare);
              return [...prev, { square: endSquare }];
            });
          } else {
            // Toggle arrow
            setArrows((prev) => {
              const exists = prev.some((a) => a.from === startSquare && a.to === endSquare);
              if (exists) return prev.filter((a) => !(a.from === startSquare && a.to === endSquare));
              return [...prev, { from: startSquare, to: endSquare }];
            });
          }
        }

        rightDragStartRef.current = null;
        rightDragHoverRef.current = null;
        setRightDragStart(null);
        setRightDragHover(null);
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (
        rightDragStartRef.current ||
        wasRightDraggingRef.current ||
        (e.target instanceof Element && e.target.closest('.chessboard-container'))
      ) {
        e.preventDefault();
      }
    };

    const handleBlur = () => {
      if (rightDragStartRef.current) {
        rightDragStartRef.current = null;
        rightDragHoverRef.current = null;
        setRightDragStart(null);
        setRightDragHover(null);
      }
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);
    window.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
      window.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  // Multi-premoves support: combine premoves array or fallback to single premove
  const allPremoves = premoves && premoves.length > 0 ? premoves : premove ? [premove] : [];

  // Parse board 8x8 from FEN
  const fenPosition = fen.split(' ')[0];
  const fenRows = fenPosition.split('/');

  const boardMatrix: ({ type: PieceSymbol; color: Color } | null)[][] = fenRows.map((row) => {
    const parsedRow: ({ type: PieceSymbol; color: Color } | null)[] = [];
    for (const char of row) {
      if (/\d/.test(char)) {
        const emptyCount = parseInt(char, 10);
        for (let i = 0; i < emptyCount; i++) {
          parsedRow.push(null);
        }
      } else {
        const isUpper = char === char.toUpperCase();
        parsedRow.push({
          type: char.toLowerCase() as PieceSymbol,
          color: isUpper ? 'w' : 'b',
        });
      }
    }
    return parsedRow;
  });

  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = ['8', '7', '6', '5', '4', '3', '2', '1'];

  const rankIndices = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const fileIndices = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];

  // Map square (e.g. 'e4') to 800x800 SVG coordinates
  const squareToSvgCoord = useCallback(
    (sq: Square) => {
      const file = sq[0];
      const rank = sq[1];
      const fIdx = files.indexOf(file);
      const rIdx = ranks.indexOf(rank);

      const col = orientation === 'w' ? fIdx : 7 - fIdx;
      const row = orientation === 'w' ? rIdx : 7 - rIdx;

      return {
        cx: col * 100 + 50,
        cy: row * 100 + 50,
        col,
        row,
      };
    },
    [orientation]
  );

  // Drag handlers
  const handleDragStart = (e: React.DragEvent, sq: Square) => {
    setDraggedSquare(sq);
    e.dataTransfer.setData('text/plain', sq);
    e.dataTransfer.effectAllowed = 'move';
    onSquareClick(sq);
  };

  const handleDragEnd = () => {
    setDraggedSquare(null);
    setDragOverSquare(null);
  };

  const handleDragOver = (e: React.DragEvent, sq: Square) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverSquare !== sq) {
      setDragOverSquare(sq);
    }
  };

  const handleDrop = (e: React.DragEvent, targetSquare: Square) => {
    e.preventDefault();
    setDragOverSquare(null);
    const sourceSquare = e.dataTransfer.getData('text/plain') as Square;
    setDraggedSquare(null);

    if (sourceSquare && sourceSquare !== targetSquare) {
      onPieceDrop(sourceSquare, targetSquare);
    }
  };

  // Mouse down on individual square
  const handleSquareMouseDown = (e: React.MouseEvent, sq: Square) => {
    if (e.button === 2) {
      e.preventDefault();
      rightDragStartRef.current = sq;
      rightDragHoverRef.current = sq;
      wasRightDraggingRef.current = false;
      setRightDragStart(sq);
      setRightDragHover(sq);
      if (onPremoveCancel) onPremoveCancel();
    } else if (e.button === 0) {
      // Left click clears all user arrows and markers
      if (arrows.length > 0 || markers.length > 0) {
        setArrows([]);
        setMarkers([]);
      }
      rightDragStartRef.current = null;
      rightDragHoverRef.current = null;
      setRightDragStart(null);
      setRightDragHover(null);
    }
  };

  const handleContainerMouseDown = (e: React.MouseEvent) => {
    if (e.button === 0) {
      if (arrows.length > 0 || markers.length > 0) {
        setArrows([]);
        setMarkers([]);
      }
    } else if (e.button === 2) {
      e.preventDefault();
    }
  };

  // Collect unique custom colors from reviewArrows for marker defs
  const customMarkerColors = useMemo(() => {
    return Array.from(
      new Set(
        reviewArrows
          .map((a) => a.color)
          .filter((c): c is string => Boolean(c))
      )
    );
  }, [reviewArrows]);

  // Render SVG arrow path
  const renderArrowPath = (
    fromSq: Square,
    toSq: Square,
    key: string,
    color: string,
    opacity = 0.85,
    markerHeadId?: string
  ) => {
    const pt1 = squareToSvgCoord(fromSq);
    const pt2 = squareToSvgCoord(toSq);

    const dCol = pt2.col - pt1.col;
    const dRow = pt2.row - pt1.row;
    const absDCol = Math.abs(dCol);
    const absDRow = Math.abs(dRow);

    const isKnight = (absDCol === 1 && absDRow === 2) || (absDCol === 2 && absDRow === 1);

    const resolvedMarkerId =
      markerHeadId ||
      (color === '#f59e0b'
        ? 'arrowhead-orange'
        : color === '#ef4444'
        ? 'arrowhead-red'
        : color === '#22c55e'
        ? 'arrowhead-green'
        : color === '#3b82f6'
        ? 'arrowhead-blue'
        : color === '#8b5cf6'
        ? 'arrowhead-purple'
        : `marker-${color.replace(/[^a-zA-Z0-9]/g, '')}`);

    if (isKnight) {
      // L-shaped Knight arrow
      let cornerX = pt1.cx;
      let cornerY = pt2.cy;
      let endX = pt2.cx;
      let endY = pt2.cy;
      const shorten = 20;

      if (absDRow === 2) {
        // 2 squares vertical, 1 square horizontal
        cornerX = pt1.cx;
        cornerY = pt2.cy;
        endX = pt2.cx > pt1.cx ? pt2.cx - shorten : pt2.cx + shorten;
        endY = pt2.cy;
      } else {
        // 2 squares horizontal, 1 square vertical
        cornerX = pt2.cx;
        cornerY = pt1.cy;
        endX = pt2.cx;
        endY = pt2.cy > pt1.cy ? pt2.cy - shorten : pt2.cy + shorten;
      }

      return (
        <path
          key={key}
          d={`M ${pt1.cx} ${pt1.cy} L ${cornerX} ${cornerY} L ${endX} ${endY}`}
          fill="none"
          stroke={color}
          strokeWidth="14"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={opacity}
          markerEnd={`url(#${resolvedMarkerId})`}
        />
      );
    }

    // Straight line or diagonal arrow
    const dx = pt2.cx - pt1.cx;
    const dy = pt2.cy - pt1.cy;
    const dist = Math.hypot(dx, dy) || 1;
    const shorten = 20;
    const targetX = pt2.cx - (dx / dist) * shorten;
    const targetY = pt2.cy - (dy / dist) * shorten;

    return (
      <line
        key={key}
        x1={pt1.cx}
        y1={pt1.cy}
        x2={targetX}
        y2={targetY}
        stroke={color}
        strokeWidth="14"
        strokeLinecap="round"
        opacity={opacity}
        markerEnd={`url(#${resolvedMarkerId})`}
      />
    );
  };

  return (
    <div
      className="chessboard-container"
      onMouseDown={handleContainerMouseDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="chessboard cm-chessboard default">
        {rankIndices.map((rankIdx, visualRowIdx) =>
          fileIndices.map((fileIdx, visualColIdx) => {
            const fileChar = files[fileIdx];
            const rankChar = ranks[rankIdx];
            const squareName = `${fileChar}${rankChar}` as Square;

            const isLight = (rankIdx + fileIdx) % 2 === 0;

            const piece = boardMatrix[rankIdx][fileIdx];
            const isSelected = selectedSquare === squareName;
            const isLastMove = lastMove && (lastMove.from === squareName || lastMove.to === squareName);
            const isInCheck = checkSquare === squareName;
            const validMoveTarget = validMoves.find((m) => m.to === squareName);
            const isDragOver = dragOverSquare === squareName;

            // Premove classes (single or multi-premove queue)
            const isPremoveFrom =
              allPremoves.some((p) => p.from === squareName) || premoveStartSquare === squareName;
            const isPremoveTo = allPremoves.some((p) => p.to === squareName);

            // Game Review highlight for this square
            const reviewHighlight = reviewHighlights.find((rh) => rh.square === squareName);

            const showRank = visualColIdx === 0;
            const showFile = visualRowIdx === 7;

            return (
              <div
                key={squareName}
                data-square={squareName}
                className={`square ${isLight ? 'light' : 'dark'} ${isSelected ? 'selected' : ''} ${
                  isLastMove ? 'last-move' : ''
                } ${isInCheck ? 'in-check' : ''} ${isDragOver ? 'drag-over' : ''} ${
                  isPremoveFrom ? 'premove-from' : ''
                } ${isPremoveTo ? 'premove-to' : ''} ${reviewHighlight?.className || ''} ${
                  reviewHighlight && !reviewHighlight.className ? 'review-highlight' : ''
                }`}
                style={reviewHighlight?.color ? { backgroundColor: reviewHighlight.color } : undefined}
                onClick={() => onSquareClick(squareName)}
                onMouseDown={(e) => handleSquareMouseDown(e, squareName)}
                onDragOver={(e) => handleDragOver(e, squareName)}
                onDrop={(e) => handleDrop(e, squareName)}
              >
                {/* Board Rank & File Labels */}
                {showRank && <span className="coord-rank">{rankChar}</span>}
                {showFile && <span className="coord-file">{fileChar}</span>}

                {/* Move Hints */}
                {validMoveTarget && !piece && !validMoveTarget.flags.includes('e') && (
                  <div className="move-hint-dot" />
                )}
                {validMoveTarget && (piece || validMoveTarget.flags.includes('e')) && (
                  <div className="move-hint-capture-ring" />
                )}

                {/* Chess Piece */}
                {piece && (
                  <div
                    className={`piece-wrapper ${draggedSquare === squareName ? 'dragging' : ''}`}
                    draggable
                    onDragStart={(e) => handleDragStart(e, squareName)}
                    onDragEnd={handleDragEnd}
                  >
                    <ChessPiece type={piece.type} color={piece.color} />
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* SVG Annotations Layer (Arrows, Markers, Premoves, Game Review) */}
        <svg
          className="chessboard-arrows-layer"
          viewBox="0 0 800 800"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            zIndex: 10,
          }}
        >
          <defs>
            {/* Orange Arrow Head (User Right-Click) */}
            <marker
              id="arrowhead-orange"
              viewBox="0 0 10 10"
              refX="6"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#f59e0b" />
            </marker>

            {/* Red Premove Arrow Head */}
            <marker
              id="arrowhead-red"
              viewBox="0 0 10 10"
              refX="6"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#ef4444" />
            </marker>

            {/* Green Arrow Head (Best Move / Review) */}
            <marker
              id="arrowhead-green"
              viewBox="0 0 10 10"
              refX="6"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#22c55e" />
            </marker>

            {/* Blue Arrow Head (Alternative / Book Move) */}
            <marker
              id="arrowhead-blue"
              viewBox="0 0 10 10"
              refX="6"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#3b82f6" />
            </marker>

            {/* Purple Arrow Head (Brilliant / Engine) */}
            <marker
              id="arrowhead-purple"
              viewBox="0 0 10 10"
              refX="6"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#8b5cf6" />
            </marker>

            {/* Preview Arrow Head */}
            <marker
              id="arrowhead-preview"
              viewBox="0 0 10 10"
              refX="6"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="rgba(245, 158, 11, 0.5)" />
            </marker>

            {/* Dynamic Custom Markers for Review Arrows */}
            {customMarkerColors.map((col) => {
              const markerId = `marker-${col.replace(/[^a-zA-Z0-9]/g, '')}`;
              return (
                <marker
                  key={markerId}
                  id={markerId}
                  viewBox="0 0 10 10"
                  refX="6"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={col} />
                </marker>
              );
            })}
          </defs>

          {/* Right-click Circle Markers */}
          {markers.map((m) => {
            const pt = squareToSvgCoord(m.square);
            return (
              <circle
                key={`marker-${m.square}`}
                cx={pt.cx}
                cy={pt.cy}
                r={41}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="7"
                opacity="0.85"
              />
            );
          })}

          {/* Game Review Arrows */}
          {reviewArrows.map((a, idx) => {
            if (a.from === a.to) return null;
            return renderArrowPath(
              a.from,
              a.to,
              `review-arrow-${a.from}-${a.to}-${idx}`,
              a.color || '#22c55e',
              a.opacity ?? 0.85
            );
          })}

          {/* User Right-Click Arrows */}
          {arrows.map((a) =>
            renderArrowPath(a.from, a.to, `arrow-${a.from}-${a.to}`, '#f59e0b', 0.85, 'arrowhead-orange')
          )}

          {/* Live Preview Arrow while dragging with right-click */}
          {rightDragStart &&
            rightDragHover &&
            rightDragStart !== rightDragHover &&
            renderArrowPath(
              rightDragStart,
              rightDragHover,
              'preview-arrow',
              'rgba(245, 158, 11, 0.5)',
              0.6,
              'arrowhead-preview'
            )}

          {/* Multiplayer Premoves Arrows (Single or Multi-premoves queue) */}
          {allPremoves.map((p, idx) =>
            p.from !== p.to
              ? renderArrowPath(
                  p.from,
                  p.to,
                  `premove-${p.from}-${p.to}-${idx}`,
                  '#ef4444',
                  0.9,
                  'arrowhead-red'
                )
              : null
          )}
        </svg>
      </div>
    </div>
  );
};
