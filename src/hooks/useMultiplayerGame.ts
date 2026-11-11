import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Chess, type Square, type Move } from 'chess.js';
import type { PlayerColor, GameOverState, CapturedPieces, TimeControl } from '../types/chess';
import { TIME_CONTROL_PRESETS } from '../types/chess';
import { soundFX } from '../utils/audio';
import { createMultiplayerChannel, type IMultiplayerChannel } from '../utils/supabase';

export type HostColorPreference = 'w' | 'b' | 'random';

export interface MultiplayerState {
  roomCode: string | null;
  isHost: boolean;
  myColor: PlayerColor | null;
  opponentConnected: boolean;
  gameStatus: 'idle' | 'waiting_for_opponent' | 'playing' | 'game_over';
  timeControl: TimeControl;
  hostColorPref: HostColorPreference;
  channelMode: 'supabase' | 'local';
}

export interface PendingPromotion {
  from: Square;
  to: Square;
  color: PlayerColor;
}

export function useMultiplayerGame() {
  const chessRef = useRef<Chess>(new Chess());
  const channelRef = useRef<IMultiplayerChannel | null>(null);

  // Connection & Room state
  const [state, setState] = useState<MultiplayerState>({
    roomCode: null,
    isHost: false,
    myColor: null,
    opponentConnected: false,
    gameStatus: 'idle',
    timeControl: TIME_CONTROL_PRESETS[0], // Unlimited by default
    hostColorPref: 'random',
    channelMode: 'local',
  });

  // Game board state
  const [fen, setFen] = useState<string>(() => chessRef.current.fen());
  const [fenHistory, setFenHistory] = useState<string[]>(() => [chessRef.current.fen()]);
  const [currentPly, setCurrentPly] = useState<number>(0);
  const [history, setHistory] = useState<Move[]>([]);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [validMoves, setValidMoves] = useState<Move[]>([]);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);

  // Draw offer state
  const [incomingDrawOffer, setIncomingDrawOffer] = useState<boolean>(false);
  const [outgoingDrawOffer, setOutgoingDrawOffer] = useState<boolean>(false);

  // Rematch offer state
  const [incomingRematchOffer, setIncomingRematchOffer] = useState<boolean>(false);
  const [outgoingRematchOffer, setOutgoingRematchOffer] = useState<boolean>(false);

  // Premove queue state (Multiplayer only) - supports unlimited multi-premoves
  const [premoves, setPremoves] = useState<Array<{ from: Square; to: Square }>>([]);
  const [premoveStart, setPremoveStart] = useState<Square | null>(null);
  const premovesRef = useRef<Array<{ from: Square; to: Square }>>([]);

  const cancelPremove = useCallback(() => {
    setPremoves([]);
    setPremoveStart(null);
    premovesRef.current = [];
  }, []);

  // Virtual board simulation helper for multi-premoves
  const getVirtualChess = useCallback(() => {
    const vChess = new Chess(chessRef.current.fen());
    for (const pm of premovesRef.current) {
      const piece = vChess.get(pm.from);
      if (piece) {
        vChess.remove(pm.from);
        vChess.put(piece, pm.to);
      }
    }
    return vChess;
  }, []);

  // Synchronized refs to avoid stale closures in event listeners
  const myColorRef = useRef<PlayerColor | null>(state.myColor);
  useEffect(() => {
    myColorRef.current = state.myColor;
  }, [state.myColor]);

  const timeControlRef = useRef<TimeControl>(state.timeControl);
  useEffect(() => {
    timeControlRef.current = state.timeControl;
  }, [state.timeControl]);

  const outgoingRematchOfferRef = useRef<boolean>(outgoingRematchOffer);
  useEffect(() => {
    outgoingRematchOfferRef.current = outgoingRematchOffer;
  }, [outgoingRematchOffer]);

  const incomingRematchOfferRef = useRef<boolean>(incomingRematchOffer);
  useEffect(() => {
    incomingRematchOfferRef.current = incomingRematchOffer;
  }, [incomingRematchOffer]);

  // Timers
  const [whiteTime, setWhiteTime] = useState<number>(0);
  const [blackTime, setBlackTime] = useState<number>(0);

  const [gameOver, setGameOver] = useState<GameOverState>({
    isOver: false,
    winner: null,
    reason: null,
    message: '',
  });

  const isViewingHistory = currentPly < history.length;
  const liveFen = fenHistory[currentPly] || fen;

  const displayedLastMove = useMemo(() => {
    if (currentPly === 0) return null;
    const m = history[currentPly - 1];
    return m ? { from: m.from, to: m.to } : null;
  }, [currentPly, history]);

  const activeColor: PlayerColor = useMemo(() => {
    return (liveFen.split(' ')[1] as PlayerColor) || 'w';
  }, [liveFen]);

  const isMyTurn = state.gameStatus === 'playing' && state.myColor === activeColor;

  const displayedFen = useMemo(() => {
    if (premoves.length === 0 || isMyTurn || isViewingHistory) {
      return liveFen;
    }
    try {
      const vChess = new Chess(fen);
      for (const pm of premoves) {
        const piece = vChess.get(pm.from);
        if (piece) {
          vChess.remove(pm.from);
          vChess.put(piece, pm.to);
        }
      }
      return vChess.fen();
    } catch {
      return liveFen;
    }
  }, [premoves, isMyTurn, isViewingHistory, liveFen, fen]);

  // Find King square for check warning highlight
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

  const isCheck: boolean = checkSquare !== null;

  // Handle Timeout
  const handleTimeout = useCallback((timedOutColor: PlayerColor) => {
    const winner: PlayerColor = timedOutColor === 'w' ? 'b' : 'w';
    const winnerName = winner === 'w' ? 'White' : 'Black';
    const timedOutName = timedOutColor === 'w' ? 'White' : 'Black';
    const goState: GameOverState = {
      isOver: true,
      winner,
      reason: 'timeout',
      message: `${timedOutName} ran out of time. ${winnerName} wins on time!`,
    };
    setGameOver(goState);
    setState((prev) => ({ ...prev, gameStatus: 'game_over' }));
    soundFX.playGameOver();

    channelRef.current?.send('timeout', { timedOutColor, goState });
  }, []);

  // Clocks countdown effect
  useEffect(() => {
    if (state.gameStatus !== 'playing' || state.timeControl.isUnlimited || gameOver.isOver || history.length === 0) {
      return;
    }

    const interval = setInterval(() => {
      if (activeColor === 'w') {
        setWhiteTime((prev) => {
          if (prev <= 1) {
            handleTimeout('w');
            return 0;
          }
          return prev - 1;
        });
      } else {
        setBlackTime((prev) => {
          if (prev <= 1) {
            handleTimeout('b');
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [state.gameStatus, state.timeControl.isUnlimited, gameOver.isOver, history.length, activeColor, handleTimeout]);

  // Check Game Over condition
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

  // Execute a verified local move & broadcast to remote opponent
  const executeLocalMove = useCallback(
    (moveData: { from: Square; to: Square; promotion?: string }) => {
      try {
        const chess = chessRef.current;
        const mover: PlayerColor = chess.turn();

        // Must be player's turn and player's color
        if (mover !== myColorRef.current) return { success: false };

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

        // Add increment
        let newWhiteTime = whiteTime;
        let newBlackTime = blackTime;
        if (!state.timeControl.isUnlimited) {
          if (mover === 'w') {
            newWhiteTime += state.timeControl.incrementSeconds;
            setWhiteTime(newWhiteTime);
          } else {
            newBlackTime += state.timeControl.incrementSeconds;
            setBlackTime(newBlackTime);
          }
        }

        // Evaluate Game Over
        const goState = checkGameOverState();
        if (goState.isOver) {
          cancelPremove();
          setGameOver(goState);
          setState((prev) => ({ ...prev, gameStatus: 'game_over' }));
          soundFX.playGameOver();
        } else {
          // Play move sound
          if (chess.inCheck()) soundFX.playCheck();
          else if (result.flags.includes('k') || result.flags.includes('q')) soundFX.playCastle();
          else if (result.flags.includes('c') || result.flags.includes('e')) soundFX.playCapture();
          else soundFX.playMove();
        }

        // Broadcast move to remote opponent
        channelRef.current?.send('move', {
          moveData,
          fen: nextFen,
          whiteTime: newWhiteTime,
          blackTime: newBlackTime,
          goState,
        });

        return { success: true, mover };
      } catch (err) {
        console.error('Invalid local move:', err);
        return { success: false };
      }
    },
    [whiteTime, blackTime, state.timeControl, checkGameOverState]
  );

  const executeLocalMoveRef = useRef(executeLocalMove);
  useEffect(() => {
    executeLocalMoveRef.current = executeLocalMove;
  }, [executeLocalMove]);

  // Apply move received from remote opponent
  const applyRemoteMove = useCallback(
    (payload: {
      moveData: { from: Square; to: Square; promotion?: string };
      fen: string;
      whiteTime: number;
      blackTime: number;
      goState: GameOverState;
    }) => {
      try {
        const chess = chessRef.current;
        const result = chess.move(payload.moveData);
        if (!result) return;

        const nextFen = chess.fen();
        const nextHistory = chess.history({ verbose: true });
        setFen(nextFen);
        setHistory(nextHistory);
        setFenHistory((prev) => [...prev, nextFen]);
        setCurrentPly(nextHistory.length);
        setSelectedSquare(null);
        setValidMoves([]);

        if (!state.timeControl.isUnlimited) {
          setWhiteTime(payload.whiteTime);
          setBlackTime(payload.blackTime);
        }

        if (payload.goState?.isOver) {
          cancelPremove();
          setGameOver(payload.goState);
          setState((prev) => ({ ...prev, gameStatus: 'game_over' }));
          soundFX.playGameOver();
          return;
        }

        if (chess.inCheck()) soundFX.playCheck();
        else if (result.flags.includes('k') || result.flags.includes('q')) soundFX.playCastle();
        else if (result.flags.includes('c') || result.flags.includes('e')) soundFX.playCapture();
        else soundFX.playMove();

        // Check if there are active premoves in queue to execute now
        if (premovesRef.current.length > 0) {
          const nextQueue = [...premovesRef.current];
          const nextPremove = nextQueue.shift()!;

          const legalMoves = chess.moves({ square: nextPremove.from, verbose: true });
          const matched = legalMoves.find((m) => m.to === nextPremove.to);
          if (matched) {
            // First queued premove is legal: advance queue and execute immediately
            setPremoves(nextQueue);
            premovesRef.current = nextQueue;
            setPremoveStart(null);

            const promo = matched.flags.includes('p') ? 'q' : undefined;
            setTimeout(() => {
              executeLocalMoveRef.current({
                from: nextPremove.from,
                to: nextPremove.to,
                promotion: promo,
              });
            }, 10);
          } else {
            // Move became illegal due to opponent's response: cancel the queue
            cancelPremove();
          }
        }
      } catch (err) {
        console.error('Failed to apply remote move:', err);
      }
    },
    [state.timeControl.isUnlimited]
  );

  // Square Click handler
  const handleSquareClick = useCallback(
    (square: Square) => {
      if (gameOver.isOver) return { success: false };

      if (!isMyTurn) {
        // Multi-premove logic during opponent's turn
        if (state.gameStatus !== 'playing') return { success: false };
        const vChess = getVirtualChess();
        const pieceOnSquare = vChess.get(square);

        if (premoveStart) {
          if (premoveStart === square) {
            // Deselect premove piece
            setPremoveStart(null);
            return { success: false };
          }
          if (pieceOnSquare && pieceOnSquare.color === state.myColor) {
            // Switch premove selection to other piece
            setPremoveStart(square);
            return { success: false };
          }
          // Queue premove
          const pm = { from: premoveStart, to: square };
          const nextQueue = [...premovesRef.current, pm];
          setPremoves(nextQueue);
          premovesRef.current = nextQueue;
          setPremoveStart(null);
          return { success: true };
        }

        if (pieceOnSquare && pieceOnSquare.color === state.myColor) {
          setPremoveStart(square);
          return { success: false };
        }

        // Clicking empty or opponent square without premoveStart cancels queued premoves
        if (premoves.length > 0) {
          cancelPremove();
        }
        return { success: false };
      }

      if (isViewingHistory) {
        setCurrentPly(history.length);
        setSelectedSquare(null);
        setValidMoves([]);
        return { success: false };
      }

      const chess = chessRef.current;
      const pieceOnSquare = chess.get(square);

      if (selectedSquare) {
        if (selectedSquare === square) {
          setSelectedSquare(null);
          setValidMoves([]);
          return { success: false };
        }

        const validMove = validMoves.find((m) => m.to === square);
        if (validMove) {
          if (validMove.flags.includes('p')) {
            setPendingPromotion({
              from: selectedSquare,
              to: square,
              color: chess.turn(),
            });
            return { success: false };
          }
          return executeLocalMove({ from: selectedSquare, to: square });
        }

        if (pieceOnSquare && pieceOnSquare.color === state.myColor) {
          setSelectedSquare(square);
          const moves = chess.moves({ square, verbose: true });
          setValidMoves(moves);
          return { success: false };
        }

        setSelectedSquare(null);
        setValidMoves([]);
        return { success: false };
      }

      if (pieceOnSquare && pieceOnSquare.color === state.myColor) {
        setSelectedSquare(square);
        const moves = chess.moves({ square, verbose: true });
        setValidMoves(moves);
        return { success: false };
      }

      return { success: false };
    },
    [
      gameOver.isOver,
      isMyTurn,
      state.gameStatus,
      premoveStart,
      premoves.length,
      getVirtualChess,
      cancelPremove,
      isViewingHistory,
      history.length,
      selectedSquare,
      validMoves,
      state.myColor,
      executeLocalMove,
    ]
  );

  // Drag and drop piece move
  const handlePieceDrop = useCallback(
    (from: Square, to: Square) => {
      if (gameOver.isOver) return;

      if (!isMyTurn) {
        if (state.gameStatus === 'playing' && from !== to) {
          const vChess = getVirtualChess();
          const piece = vChess.get(from);
          if (piece && piece.color === state.myColor) {
            const pm = { from, to };
            const nextQueue = [...premovesRef.current, pm];
            setPremoves(nextQueue);
            premovesRef.current = nextQueue;
            setPremoveStart(null);
          }
        }
        return;
      }

      if (isViewingHistory) {
        setCurrentPly(history.length);
        return;
      }

      const legalMoves = chessRef.current.moves({ square: from, verbose: true });
      const targetMove = legalMoves.find((m) => m.to === to);

      if (targetMove) {
        if (targetMove.flags.includes('p')) {
          setPendingPromotion({
            from,
            to,
            color: chessRef.current.turn(),
          });
        } else {
          executeLocalMove({ from, to });
        }
      }
    },
    [gameOver.isOver, isMyTurn, state.gameStatus, state.myColor, isViewingHistory, history.length, executeLocalMove]
  );

  // Complete promotion
  const completePromotion = useCallback(
    (pieceType: 'q' | 'r' | 'b' | 'n') => {
      if (!pendingPromotion) return { success: false };
      const { from, to } = pendingPromotion;
      setPendingPromotion(null);
      return executeLocalMove({ from, to, promotion: pieceType });
    },
    [pendingPromotion, executeLocalMove]
  );

  const cancelPromotion = useCallback(() => {
    setPendingPromotion(null);
    setSelectedSquare(null);
    setValidMoves([]);
  }, []);

  // Resign
  const resign = useCallback(() => {
    if (gameOver.isOver || !state.myColor) return;
    const resigningColor = state.myColor;
    const winner: PlayerColor = resigningColor === 'w' ? 'b' : 'w';
    const winnerName = winner === 'w' ? 'White' : 'Black';
    const resigningName = resigningColor === 'w' ? 'White' : 'Black';
    const goState: GameOverState = {
      isOver: true,
      winner,
      reason: 'resignation',
      message: `${resigningName} resigned. ${winnerName} wins!`,
    };

    setGameOver(goState);
    setState((prev) => ({ ...prev, gameStatus: 'game_over' }));
    soundFX.playGameOver();

    channelRef.current?.send('resign', { resigningColor, goState });
  }, [gameOver.isOver, state.myColor]);

  // Offer Draw
  const offerDraw = useCallback(() => {
    if (gameOver.isOver || outgoingDrawOffer) return;
    setOutgoingDrawOffer(true);
    channelRef.current?.send('draw-offer', { offeredBy: state.myColor });
  }, [gameOver.isOver, outgoingDrawOffer, state.myColor]);

  // Respond to Draw Offer
  const respondDraw = useCallback((accept: boolean) => {
    setIncomingDrawOffer(false);
    if (accept) {
      const goState: GameOverState = {
        isOver: true,
        winner: 'draw',
        reason: 'draw_agreed',
        message: 'Game drawn by mutual agreement.',
      };
      setGameOver(goState);
      setState((prev) => ({ ...prev, gameStatus: 'game_over' }));
      soundFX.playGameOver();

      channelRef.current?.send('draw-response', { accepted: true, goState });
    } else {
      channelRef.current?.send('draw-response', { accepted: false });
    }
  }, []);

  // Restart match internally
  const restartGame = useCallback((assignedColor: PlayerColor, tc: TimeControl) => {
    chessRef.current = new Chess();
    setFen(chessRef.current.fen());
    setFenHistory([chessRef.current.fen()]);
    setCurrentPly(0);
    setHistory([]);
    setSelectedSquare(null);
    setValidMoves([]);
    setPendingPromotion(null);
    cancelPremove();
    setIncomingDrawOffer(false);
    setOutgoingDrawOffer(false);
    setIncomingRematchOffer(false);
    setOutgoingRematchOffer(false);
    setGameOver({ isOver: false, winner: null, reason: null, message: '' });

    setWhiteTime(tc.initialSeconds);
    setBlackTime(tc.initialSeconds);

    setState((prev) => ({
      ...prev,
      myColor: assignedColor,
      timeControl: tc,
      gameStatus: 'playing',
    }));
  }, []);

  // Respond Rematch
  const respondRematch = useCallback(
    (accept: boolean) => {
      setIncomingRematchOffer(false);
      setOutgoingRematchOffer(false);
      if (accept) {
        // Swap colors for rematch
        const currentCol = myColorRef.current || 'w';
        const newMyColor: PlayerColor = currentCol === 'w' ? 'b' : 'w';
        const tc = timeControlRef.current;
        restartGame(newMyColor, tc);
        channelRef.current?.send('rematch-accept', { timeControl: tc });
      } else {
        channelRef.current?.send('rematch-decline', {});
      }
    },
    [restartGame]
  );

  const respondRematchRef = useRef(respondRematch);
  useEffect(() => {
    respondRematchRef.current = respondRematch;
  }, [respondRematch]);

  // Request Rematch
  const requestRematch = useCallback(() => {
    if (incomingRematchOfferRef.current) {
      respondRematch(true);
      return;
    }
    if (outgoingRematchOffer) return;
    setOutgoingRematchOffer(true);
    channelRef.current?.send('rematch-request', {});
  }, [outgoingRematchOffer, respondRematch]);

  // Common listeners for moves, draws, resign, rematch
  const setupCommonChannelListeners = useCallback(
    (channel: IMultiplayerChannel) => {
      channel.on('move', (payload) => {
        applyRemoteMove(payload);
      });

      channel.on('resign', (payload) => {
        cancelPremove();
        setGameOver(payload.goState);
        setState((prev) => ({ ...prev, gameStatus: 'game_over' }));
        soundFX.playGameOver();
      });

      channel.on('timeout', (payload) => {
        cancelPremove();
        setGameOver(payload.goState);
        setState((prev) => ({ ...prev, gameStatus: 'game_over' }));
        soundFX.playGameOver();
      });

      channel.on('draw-offer', () => {
        setIncomingDrawOffer(true);
      });

      channel.on('draw-response', (payload: { accepted: boolean; goState?: GameOverState }) => {
        setOutgoingDrawOffer(false);
        if (payload.accepted && payload.goState) {
          cancelPremove();
          setGameOver(payload.goState);
          setState((prev) => ({ ...prev, gameStatus: 'game_over' }));
          soundFX.playGameOver();
        }
      });

      channel.on('rematch-request', () => {
        if (outgoingRematchOfferRef.current) {
          respondRematchRef.current(true);
        } else {
          setIncomingRematchOffer(true);
        }
      });

      channel.on('rematch-accept', (payload: { timeControl: TimeControl }) => {
        setOutgoingRematchOffer(false);
        setIncomingRematchOffer(false);
        const currentCol = myColorRef.current || 'w';
        const nextColor: PlayerColor = currentCol === 'w' ? 'b' : 'w';
        restartGame(nextColor, payload.timeControl);
      });

      channel.on('rematch-decline', () => {
        setOutgoingRematchOffer(false);
        setIncomingRematchOffer(false);
      });
    },
    [applyRemoteMove, restartGame]
  );

  // Create Room (Host)
  const createRoom = useCallback(
    (timeControl: TimeControl, colorPref: HostColorPreference) => {
      // 3-digit room code: 100 to 999
      const code = Math.floor(100 + Math.random() * 900).toString();
      const channel = createMultiplayerChannel(code);
      channelRef.current = channel;

      setState({
        roomCode: code,
        isHost: true,
        myColor: null, // Assigned once guest joins or matches
        opponentConnected: false,
        gameStatus: 'waiting_for_opponent',
        timeControl,
        hostColorPref: colorPref,
        channelMode: channel.mode,
      });

      // Listen for guest join
      channel.on('guest-joined', () => {
        // Decide colors
        let hostColor: PlayerColor = 'w';
        if (colorPref === 'w') hostColor = 'w';
        else if (colorPref === 'b') hostColor = 'b';
        else hostColor = Math.random() < 0.5 ? 'w' : 'b';

        const guestColor: PlayerColor = hostColor === 'w' ? 'b' : 'w';

        // Send start game packet to guest
        channel.send('start-game', {
          hostColor,
          guestColor,
          timeControl,
        });

        restartGame(hostColor, timeControl);
        setState((prev) => ({
          ...prev,
          opponentConnected: true,
          myColor: hostColor,
          gameStatus: 'playing',
        }));
      });

      setupCommonChannelListeners(channel);
    },
    [restartGame, setupCommonChannelListeners]
  );

  // Join Room (Guest)
  const joinRoom = useCallback(
    (code: string, onError: (msg: string) => void) => {
      // Validate 3 digits
      if (!/^\d{3}$/.test(code)) {
        onError('Room code must be exactly 3 integers (e.g. 742)');
        return;
      }

      const channel = createMultiplayerChannel(code);
      channelRef.current = channel;

      setState((prev) => ({
        ...prev,
        roomCode: code,
        isHost: false,
        channelMode: channel.mode,
        gameStatus: 'waiting_for_opponent',
      }));

      // Listen for host's start-game event
      channel.on('start-game', (payload: { hostColor: PlayerColor; guestColor: PlayerColor; timeControl: TimeControl }) => {
        restartGame(payload.guestColor, payload.timeControl);
        setState((prev) => ({
          ...prev,
          opponentConnected: true,
          myColor: payload.guestColor,
          timeControl: payload.timeControl,
          gameStatus: 'playing',
        }));
      });

      setupCommonChannelListeners(channel);

      // Announce presence to host
      setTimeout(() => {
        channel.send('guest-joined', {});
      }, 300);
    },
    [restartGame, setupCommonChannelListeners]
  );

  // Leave Room / Return to Menu
  const leaveRoom = useCallback(() => {
    channelRef.current?.leave();
    channelRef.current = null;
    chessRef.current = new Chess();
    cancelPremove();
    setState({
      roomCode: null,
      isHost: false,
      myColor: null,
      opponentConnected: false,
      gameStatus: 'idle',
      timeControl: TIME_CONTROL_PRESETS[0],
      hostColorPref: 'random',
      channelMode: 'local',
    });
    setFen(chessRef.current.fen());
    setHistory([]);
    setFenHistory([chessRef.current.fen()]);
    setCurrentPly(0);
    setGameOver({ isOver: false, winner: null, reason: null, message: '' });
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      channelRef.current?.leave();
    };
  }, []);

  // History navigation methods
  const goToMove = useCallback((plyIndex: number) => {
    if (plyIndex >= 0 && plyIndex <= history.length) {
      setCurrentPly(plyIndex);
      setSelectedSquare(null);
      setValidMoves([]);
      cancelPremove();
    }
  }, [history.length, cancelPremove]);

  const goToPrevMove = useCallback(() => {
    setCurrentPly((prev) => Math.max(0, prev - 1));
    setSelectedSquare(null);
    setValidMoves([]);
    cancelPremove();
  }, [cancelPremove]);

  const goToNextMove = useCallback(() => {
    setCurrentPly((prev) => Math.min(history.length, prev + 1));
    setSelectedSquare(null);
    setValidMoves([]);
    cancelPremove();
  }, [history.length, cancelPremove]);

  const goToFirstMove = useCallback(() => {
    setCurrentPly(0);
    setSelectedSquare(null);
    setValidMoves([]);
    cancelPremove();
  }, [cancelPremove]);

  const goToLastMove = useCallback(() => {
    setCurrentPly(history.length);
    setSelectedSquare(null);
    setValidMoves([]);
  }, [history.length]);

  // Captured pieces calculation
  const capturedPieces = useMemo(() => {
    const defaultPieces = (): CapturedPieces => ({
      w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
      b: { p: 0, n: 0, b: 0, r: 0, q: 0 },
    });

    try {
      const startPieces = { p: 8, n: 2, b: 2, r: 2, q: 1 };
      const currentBoard = new Chess(displayedFen).board();

      const alive = {
        w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
        b: { p: 0, n: 0, b: 0, r: 0, q: 0 },
      };

      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const piece = currentBoard[r][c];
          if (piece && piece.type !== 'k') {
            alive[piece.color][piece.type]++;
          }
        }
      }

      const captured: CapturedPieces = {
        w: {
          p: Math.max(0, startPieces.p - alive.w.p),
          n: Math.max(0, startPieces.n - alive.w.n),
          b: Math.max(0, startPieces.b - alive.w.b),
          r: Math.max(0, startPieces.r - alive.w.r),
          q: Math.max(0, startPieces.q - alive.w.q),
        },
        b: {
          p: Math.max(0, startPieces.p - alive.b.p),
          n: Math.max(0, startPieces.n - alive.b.n),
          b: Math.max(0, startPieces.b - alive.b.b),
          r: Math.max(0, startPieces.r - alive.b.r),
          q: Math.max(0, startPieces.q - alive.b.q),
        },
      };

      const pieceValues = { p: 1, n: 3, b: 3, r: 5, q: 9 };
      let whiteScore = 0;
      let blackScore = 0;

      for (const t of ['p', 'n', 'b', 'r', 'q'] as const) {
        whiteScore += alive.w[t] * pieceValues[t];
        blackScore += alive.b[t] * pieceValues[t];
      }

      let advantage: { color: PlayerColor | null; points: number } = { color: null, points: 0 };
      if (whiteScore > blackScore) advantage = { color: 'w', points: whiteScore - blackScore };
      else if (blackScore > whiteScore) advantage = { color: 'b', points: blackScore - whiteScore };

      return { captured, advantage };
    } catch {
      return { captured: defaultPieces(), advantage: { color: null, points: 0 } };
    }
  }, [displayedFen]);

  // Format timer display
  const formatTime = (color: PlayerColor): string => {
    if (state.timeControl.isUnlimited) return '∞';
    const s = color === 'w' ? whiteTime : blackTime;
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const isLowTime = (color: PlayerColor): boolean => {
    if (state.timeControl.isUnlimited) return false;
    const s = color === 'w' ? whiteTime : blackTime;
    return s > 0 && s <= 30;
  };

  return {
    state,
    chess: chessRef.current,
    fen: displayedFen,
    currentPly,
    history,
    selectedSquare,
    validMoves,
    lastMove: displayedLastMove,
    checkSquare,
    isCheck,
    activeColor,
    isMyTurn,
    gameOver,
    isViewingHistory,
    capturedPieces,
    pendingPromotion,
    whiteTime,
    blackTime,
    incomingDrawOffer,
    outgoingDrawOffer,
    incomingRematchOffer,
    outgoingRematchOffer,
    premove: premoves[0] || null,
    premoves,
    premoveStart,
    cancelPremove,
    createRoom,
    joinRoom,
    leaveRoom,
    handleSquareClick,
    handlePieceDrop,
    completePromotion,
    cancelPromotion,
    resign,
    offerDraw,
    respondDraw,
    requestRematch,
    respondRematch,
    goToMove,
    goToPrevMove,
    goToNextMove,
    goToFirstMove,
    goToLastMove,
    formatTime,
    isLowTime,
  };
}
