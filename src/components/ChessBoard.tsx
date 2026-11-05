import React, { useState } from 'react';
import type { Square, PieceSymbol, Color, Move } from 'chess.js';
import type { PlayerColor } from '../types/chess';
import { ChessPiece } from './ChessPieces';
import './ChessBoard.css';

interface ChessBoardProps {
  fen: string;
  orientation: PlayerColor;
  selectedSquare: Square | null;
  validMoves: Move[];
  lastMove: { from: Square; to: Square } | null;
  checkSquare: Square | null;
  onSquareClick: (square: Square) => void;
  onPieceDrop: (from: Square, to: Square) => void;
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  orientation,
  selectedSquare,
  validMoves,
  lastMove,
  checkSquare,
  onSquareClick,
  onPieceDrop,
}) => {
  const [draggedSquare, setDraggedSquare] = useState<Square | null>(null);
  const [dragOverSquare, setDragOverSquare] = useState<Square | null>(null);

  // Parse board 8x8 from FEN
  // fen format: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
  const fenPosition = fen.split(' ')[0];
  const fenRows = fenPosition.split('/');

  // 8x8 board representation [rank 0..7][file 0..7], where rank 0 is 8th rank and rank 7 is 1st rank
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

  // Determine square coordinates according to orientation
  // When orientation === 'w': ranks top-to-bottom 8..1, files left-to-right a..h
  // When orientation === 'b': ranks top-to-bottom 1..8, files left-to-right h..a
  const rankIndices = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const fileIndices = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];

  const handleDragStart = (e: React.DragEvent, sq: Square) => {
    setDraggedSquare(sq);
    e.dataTransfer.setData('text/plain', sq);
    e.dataTransfer.effectAllowed = 'move';
    onSquareClick(sq); // Trigger move highlights immediately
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

  return (
    <div className="chessboard-container">
      <div className="chessboard cm-chessboard default">
        {rankIndices.map((rankIdx, visualRowIdx) =>
          fileIndices.map((fileIdx, visualColIdx) => {
            const fileChar = files[fileIdx];
            const rankChar = ranks[rankIdx];
            const squareName = `${fileChar}${rankChar}` as Square;

            // (rankIdx + fileIdx) % 2 === 0 is light square in standard 8x8 (a8 is light)
            const isLight = (rankIdx + fileIdx) % 2 === 0;

            const piece = boardMatrix[rankIdx][fileIdx];
            const isSelected = selectedSquare === squareName;
            const isLastMove = lastMove && (lastMove.from === squareName || lastMove.to === squareName);
            const isInCheck = checkSquare === squareName;
            const validMoveTarget = validMoves.find((m) => m.to === squareName);
            const isDragOver = dragOverSquare === squareName;

            // Show rank coordinate on leftmost column of visible board
            const showRank = visualColIdx === 0;
            // Show file coordinate on bottommost row of visible board
            const showFile = visualRowIdx === 7;

            return (
              <div
                key={squareName}
                data-square={squareName}
                className={`square ${isLight ? 'light' : 'dark'} ${isSelected ? 'selected' : ''} ${
                  isLastMove ? 'last-move' : ''
                } ${isInCheck ? 'in-check' : ''} ${isDragOver ? 'drag-over' : ''}`}
                onClick={() => onSquareClick(squareName)}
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
      </div>
    </div>
  );
};
