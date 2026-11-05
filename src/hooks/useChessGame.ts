import { useState, useRef, useCallback, useMemo } from 'react';
import { Chess, type Square, type Move } from 'chess.js';
import type { PlayerColor, GameOverState, CapturedPieces } from '../types/chess';
import { soundFX } from '../utils/audio';

export interface PendingPromotion {
  from: Square;
  to: Square;
  color: PlayerColor;
}

export interface MoveResult {
  success: boolean;
  mover?: PlayerColor;
}

export function useChessGame() {
  const chessRef = useRef<Chess>(new Chess());
  const [fen, setFen] = useState<string>(chessRef.current.fen());
  const [fenHistory, setFenHistory] = useState<string[]>([chessRef.current.fen()]);
  const [currentPly, setCurrentPly] = useState<number>(0);
  const [history, setHistory] = useState<Move[]>([]);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [validMoves, setValidMoves] = useState<Move[]>([]);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const [autoFlip, setAutoFlip] = useState<boolean>(true);
  const [orientation, setOrientation] = useState<PlayerColor>('w');

  const [gameOver, setGameOver] = useState<GameOverState>({
    isOver: false,
    winner: null,
    reason: null,
    message: '',
  });

  const isViewingHistory = currentPly < history.length;
  const displayedFen = fenHistory[currentPly] || fen;

  const displayedLastMove = useMemo(() => {
    if (currentPly === 0) return null;
    const m = history[currentPly - 1];
    return m ? { from: m.from, to: m.to } : null;
  }, [currentPly, history]);

  const activeColor: PlayerColor = chessRef.current.turn();
  const isCheck: boolean = chessRef.current.inCheck();

  // Find King square for check warning highlight on displayed position
  const checkSquare: Square | null = useMemo(() => {
    try {
      const tempChess = new Chess(displayedFen);
      if (!tempChess.inCheck()) return null;
      const turn = tempChess.turn();
      const board = tempChess.board();
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const piece = board[r][c];
          if (piece && piece.type === 'k' && piece.color === turn) {
            return piece.square;
          }
        }
      }
    } catch {
      // fallback
    }
    return null;
  }, [displayedFen]);

  // Check game over condition
  const checkGameOverState = useCallback((): GameOverState => {
    const chess = chessRef.current;
    if (chess.isCheckmate()) {
      const winner: PlayerColor = chess.turn() === 'w' ? 'b' : 'w';
      const winnerName = winner === 'w' ? 'White' : 'Black';
      return {
        isOver: true,
        winner,
        reason: 'checkmate',
        message: `Checkmate! ${winnerName} wins.`,
      };
    }

    if (chess.isStalemate()) {
      return {
        isOver: true,
        winner: 'draw',
        reason: 'stalemate',
        message: 'Draw by Stalemate (no legal moves).',
      };
    }

    if (chess.isThreefoldRepetition()) {
      return {
        isOver: true,
        winner: 'draw',
        reason: 'threefold_repetition',
        message: 'Draw by Threefold Repetition.',
      };
    }

    if (chess.isInsufficientMaterial()) {
      return {
        isOver: true,
        winner: 'draw',
        reason: 'insufficient_material',
        message: 'Draw by Insufficient Mating Material.',
      };
    }

    if (chess.isDraw()) {
      return {
        isOver: true,
        winner: 'draw',
        reason: 'fifty_moves',
        message: 'Draw by 50-move rule.',
      };
    }

    return {
      isOver: false,
      winner: null,
      reason: null,
      message: '',
    };
  }, []);

  // Execute a verified move
  const executeMove = useCallback(
    (moveData: { from: Square; to: Square; promotion?: string }): MoveResult => {
      try {
        const chess = chessRef.current;
        const mover: PlayerColor = chess.turn();
        const result = chess.move(moveData);

        if (!result) return { success: false };

        const nextFen = chess.fen();
        const nextHistory = chess.history({ verbose: true });
        setFen(nextFen);
        setHistory(nextHistory);
        setFenHistory((prev) => [...prev, nextFen]);
        setCurrentPly(nextHistory.length);
        setSelectedSquare(null);
        setValidMoves([]);

        // Evaluate Game Over
        const goState = checkGameOverState();
        if (goState.isOver) {
          setGameOver(goState);
          soundFX.playGameOver();
        } else {
          // Play appropriate move audio
          if (chess.inCheck()) {
            soundFX.playCheck();
          } else if (result.flags.includes('k') || result.flags.includes('q')) {
            soundFX.playCastle();
          } else if (
            result.flags.includes('c') ||
            result.flags.includes('e')
          ) {
            soundFX.playCapture();
          } else {
            soundFX.playMove();
          }

          // Handle Auto-flip board
          if (autoFlip) {
            setOrientation(chess.turn());
          }
        }

        return { success: true, mover };
      } catch (err) {
        console.error('Invalid move attempt:', err);
        return { success: false };
      }
    },
    [autoFlip, checkGameOverState]
  );

  // User square selection / click
  const handleSquareClick = useCallback(
    (square: Square): MoveResult => {
      if (gameOver.isOver) return { success: false };

      // If viewing history, clicking snaps back to live board
      if (isViewingHistory) {
        setCurrentPly(history.length);
        setSelectedSquare(null);
        setValidMoves([]);
        return { success: false };
      }

      const chess = chessRef.current;
      const pieceOnSquare = chess.get(square);

      // If a square is already selected
      if (selectedSquare) {
        if (selectedSquare === square) {
          // Deselect
          setSelectedSquare(null);
          setValidMoves([]);
          return { success: false };
        }

        // Check if clicked square is among valid moves
        const validMove = validMoves.find((m) => m.to === square);

        if (validMove) {
          // Check for pawn promotion
          const isPromotion = validMove.flags.includes('p');
          if (isPromotion) {
            setPendingPromotion({
              from: selectedSquare,
              to: square,
              color: chess.turn(),
            });
            return { success: false }; // Staging only; move completes when piece is picked
          }

          // Regular move
          return executeMove({ from: selectedSquare, to: square });
        }

        // If clicking another piece of the same color, switch selection
        if (pieceOnSquare && pieceOnSquare.color === chess.turn()) {
          setSelectedSquare(square);
          const moves = chess.moves({ square, verbose: true });
          setValidMoves(moves);
          return { success: false };
        }

        // Clicking an invalid square deselects
        setSelectedSquare(null);
        setValidMoves([]);
        return { success: false };
      }

      // No square currently selected: select if piece belongs to active player
      if (pieceOnSquare && pieceOnSquare.color === chess.turn()) {
        setSelectedSquare(square);
        const moves = chess.moves({ square, verbose: true });
        setValidMoves(moves);
        return { success: false };
      }

      return { success: false };
    },
    [gameOver.isOver, selectedSquare, validMoves, executeMove]
  );

  // Complete promotion selection
  const completePromotion = useCallback(
    (pieceType: 'q' | 'r' | 'b' | 'n'): MoveResult => {
      if (!pendingPromotion) return { success: false };
      const { from, to } = pendingPromotion;
      setPendingPromotion(null);
      return executeMove({ from, to, promotion: pieceType });
    },
    [pendingPromotion, executeMove]
  );

  const cancelPromotion = useCallback(() => {
    setPendingPromotion(null);
    setSelectedSquare(null);
    setValidMoves([]);
  }, []);

  // Resign
  const resign = useCallback(
    (resigningColor: PlayerColor) => {
      if (gameOver.isOver) return;
      const winner: PlayerColor = resigningColor === 'w' ? 'b' : 'w';
      const winnerName = winner === 'w' ? 'White' : 'Black';
      const resigningName = resigningColor === 'w' ? 'White' : 'Black';
      setGameOver({
        isOver: true,
        winner,
        reason: 'resignation',
        message: `${resigningName} resigned. ${winnerName} wins!`,
      });
      soundFX.playGameOver();
    },
    [gameOver.isOver]
  );

  // Agreed draw
  const agreeDraw = useCallback(() => {
    if (gameOver.isOver) return;
    setGameOver({
      isOver: true,
      winner: 'draw',
      reason: 'draw_agreed',
      message: 'Game drawn by mutual agreement.',
    });
    soundFX.playGameOver();
  }, [gameOver.isOver]);

  // Timeout
  const handleTimeout = useCallback(
    (timedOutColor: PlayerColor) => {
      if (gameOver.isOver) return;
      const winnerColor: PlayerColor = timedOutColor === 'w' ? 'b' : 'w';
      const timedOutName = timedOutColor === 'w' ? 'White' : 'Black';
      const winnerName = winnerColor === 'w' ? 'White' : 'Black';

      // FIDE Article 6.9: If player runs out of time, but opponent has insufficient material
      // to checkmate by any legal series of moves, the game is a draw.
      const hasInsufficientMaterialToMate = chessRef.current.isInsufficientMaterial();

      if (hasInsufficientMaterialToMate) {
        setGameOver({
          isOver: true,
          winner: 'draw',
          reason: 'timeout',
          message: `${timedOutName} ran out of time, but ${winnerName} has insufficient material to mate. Draw!`,
        });
      } else {
        setGameOver({
          isOver: true,
          winner: winnerColor,
          reason: 'timeout',
          message: `${timedOutName} ran out of time. ${winnerName} wins on time!`,
        });
      }
      soundFX.playGameOver();
    },
    [gameOver.isOver]
  );

  // Reset Game
  const resetGame = useCallback(() => {
    chessRef.current = new Chess();
    const initialFen = chessRef.current.fen();
    setFen(initialFen);
    setFenHistory([initialFen]);
    setCurrentPly(0);
    setHistory([]);
    setSelectedSquare(null);
    setValidMoves([]);
    setPendingPromotion(null);
    setOrientation('w');
    setGameOver({
      isOver: false,
      winner: null,
      reason: null,
      message: '',
    });
  }, []);

  // Navigation functions for move history time-travel
  const goToMove = useCallback(
    (ply: number) => {
      setCurrentPly(Math.max(0, Math.min(history.length, ply)));
      setSelectedSquare(null);
      setValidMoves([]);
    },
    [history.length]
  );

  const goToFirstMove = useCallback(() => {
    goToMove(0);
  }, [goToMove]);

  const goToPrevMove = useCallback(() => {
    setCurrentPly((prev) => Math.max(0, prev - 1));
    setSelectedSquare(null);
    setValidMoves([]);
  }, []);

  const goToNextMove = useCallback(() => {
    setCurrentPly((prev) => Math.min(history.length, prev + 1));
    setSelectedSquare(null);
    setValidMoves([]);
  }, [history.length]);

  const goToLastMove = useCallback(() => {
    goToMove(history.length);
  }, [goToMove, history.length]);

  // Captured pieces and material counts
  const capturedPieces = useMemo((): {
    captured: CapturedPieces;
    whiteScore: number;
    blackScore: number;
    advantage: { color: PlayerColor | null; points: number };
  } => {
    const board = chessRef.current.board();
    const currentCounts = {
      w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
      b: { p: 0, n: 0, b: 0, r: 0, q: 0 },
    };

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = board[r][c];
        if (piece && piece.type !== 'k') {
          currentCounts[piece.color][piece.type]++;
        }
      }
    }

    // Standard starting counts
    const startingCounts = { p: 8, n: 2, b: 2, r: 2, q: 1 };
    const captured: CapturedPieces = {
      w: {
        p: Math.max(0, startingCounts.p - currentCounts.w.p),
        n: Math.max(0, startingCounts.n - currentCounts.w.n),
        b: Math.max(0, startingCounts.b - currentCounts.w.b),
        r: Math.max(0, startingCounts.r - currentCounts.w.r),
        q: Math.max(0, startingCounts.q - currentCounts.w.q),
      },
      b: {
        p: Math.max(0, startingCounts.p - currentCounts.b.p),
        n: Math.max(0, startingCounts.n - currentCounts.b.n),
        b: Math.max(0, startingCounts.b - currentCounts.b.b),
        r: Math.max(0, startingCounts.r - currentCounts.b.r),
        q: Math.max(0, startingCounts.q - currentCounts.b.q),
      },
    };

    const pieceValues = { p: 1, n: 3, b: 3, r: 5, q: 9 };
    // Compute total material value on the board for each side
    const whitePoints =
      currentCounts.w.p * pieceValues.p +
      currentCounts.w.n * pieceValues.n +
      currentCounts.w.b * pieceValues.b +
      currentCounts.w.r * pieceValues.r +
      currentCounts.w.q * pieceValues.q;

    const blackPoints =
      currentCounts.b.p * pieceValues.p +
      currentCounts.b.n * pieceValues.n +
      currentCounts.b.b * pieceValues.b +
      currentCounts.b.r * pieceValues.r +
      currentCounts.b.q * pieceValues.q;

    const diff = whitePoints - blackPoints;

    return {
      captured,
      whiteScore: whitePoints,
      blackScore: blackPoints,
      advantage: {
        color: diff > 0 ? 'w' : diff < 0 ? 'b' : null,
        points: Math.abs(diff),
      },
    };
  }, [fen]);

  // Flip board manually
  const toggleOrientation = useCallback(() => {
    setOrientation((prev) => (prev === 'w' ? 'b' : 'w'));
  }, []);

  return {
    chess: chessRef.current,
    fen: displayedFen,
    liveFen: fen,
    history,
    currentPly,
    isViewingHistory,
    activeColor,
    isCheck,
    checkSquare,
    selectedSquare: isViewingHistory ? null : selectedSquare,
    validMoves: isViewingHistory ? [] : validMoves,
    lastMove: displayedLastMove,
    pendingPromotion,
    autoFlip,
    orientation,
    gameOver,
    capturedPieces,
    setAutoFlip,
    setOrientation,
    toggleOrientation,
    handleSquareClick,
    executeMove,
    completePromotion,
    cancelPromotion,
    resign,
    agreeDraw,
    handleTimeout,
    resetGame,
    goToMove,
    goToFirstMove,
    goToPrevMove,
    goToNextMove,
    goToLastMove,
  };
}
