import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Chess, type Move, type Square } from 'chess.js';
import {
  Flag,
  Handshake,
  Crown,
  AlertTriangle,
  WifiOff,
  BarChart2,
  Eye,
  Swords,
  Check,
  X,
} from 'lucide-react';
import { ChessBoard } from '../../components/ChessBoard';
import { PlayerCard } from '../../components/PlayerCard';
import { MoveHistory } from '../../components/MoveHistory';
import { PromotionModal } from '../../components/PromotionModal';
import type { CapturedPieces, PlayerColor } from '../../types/chess';
import { soundFX } from '../../utils/audio';
import { computeLiveClockMs, evaluateChessMove } from '../engine/tournamentEngine';
import {
  getConnectionHealth,
  type TournamentMatch,
  type TournamentSnapshot,
} from '../types';

interface TournamentMatchBoardProps {
  snapshot: TournamentSnapshot;
  match: TournamentMatch;
  myPlayerId: string;
  serverClockOffsetMs: number;
  busy: boolean;
  onSubmitMove: (params: {
    matchId: string;
    ply: number;
    from: Square;
    to: Square;
    promotion?: string;
    san: string;
    nextFen: string;
    claimResult: string | null;
    claimReason: string | null;
  }) => Promise<void>;
  onResign: (matchId: string) => Promise<void>;
  onOfferDraw: (matchId: string) => Promise<void>;
  onRespondDraw: (matchId: string, accept: boolean) => Promise<void>;
  onClaimTimeout: (matchId: string, insufficientMaterial: boolean) => Promise<void>;
  onClaimDisconnectForfeit: (matchId: string) => Promise<void>;
  onReviewMatch: (match: TournamentMatch) => void;
}

function formatClockMs(ms: number): string {
  if (ms <= 0) return '0:00';
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  if (totalSec < 10) {
    return `0:0${(Math.max(0, ms) / 1000).toFixed(1)}`;
  }
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const TournamentMatchBoard: React.FC<TournamentMatchBoardProps> = ({
  snapshot,
  match,
  myPlayerId,
  serverClockOffsetMs,
  busy,
  onSubmitMove,
  onResign,
  onOfferDraw,
  onRespondDraw,
  onClaimTimeout,
  onClaimDisconnectForfeit,
  onReviewMatch,
}) => {
  const { tournament, players, rounds, matches } = snapshot;

  const myColor: PlayerColor | null =
    match.whitePlayerId === myPlayerId
      ? 'w'
      : match.blackPlayerId === myPlayerId
      ? 'b'
      : null;
  const isParticipant = myColor !== null && snapshot.isParticipant;
  const orientation: PlayerColor = myColor ?? 'w';
  const topColor: PlayerColor = orientation === 'w' ? 'b' : 'w';
  const bottomColor: PlayerColor = orientation;

  const whitePlayer = players.find((p) => p.playerId === match.whitePlayerId);
  const blackPlayer = players.find((p) => p.playerId === match.blackPlayerId);
  const opponentPlayer =
    myColor === 'w' ? blackPlayer : myColor === 'b' ? whitePlayer : null;

  const roundObj = rounds.find((r) => r.id === match.roundId);
  const roundMatches = matches.filter((m) => m.roundId === match.roundId);
  const completedInRound = roundMatches.filter((m) => m.status === 'completed').length;

  // Reconstruct authoritative chess instance and verbose Move[] history from stored moves
  const { chess, history, fenHistory } = useMemo(() => {
    const c = new Chess();
    const fens: string[] = [c.fen()];
    for (const mv of match.gameState.moves) {
      try {
        c.move({
          from: mv.from as Square,
          to: mv.to as Square,
          promotion: mv.promotion,
        });
        fens.push(c.fen());
      } catch {
        break;
      }
    }
    return {
      chess: c,
      history: c.history({ verbose: true }),
      fenHistory: fens,
    };
  }, [match.gameState.moves]);

  // Selection, history navigation, promotion, premove, resign confirm state
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [validMoves, setValidMoves] = useState<Move[]>([]);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: PlayerColor;
  } | null>(null);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [premoves, setPremoves] = useState<Array<{ from: Square; to: Square }>>([]);
  const [premoveStart, setPremoveStart] = useState<Square | null>(null);
  const [showResignConfirm, setShowResignConfirm] = useState<boolean>(false);
  const [submittingMove, setSubmittingMove] = useState<boolean>(false);

  const isUnlimited =
    tournament.timeControl === 0 || tournament.timeControlId === 'unlimited';

  // Live clock tick (set only inside async interval callback)
  const [liveTickMs, setLiveTickMs] = useState<number>(() => Date.now() + serverClockOffsetMs);

  useEffect(() => {
    if (match.status !== 'in_progress' || isUnlimited) return;
    const interval = setInterval(() => {
      setLiveTickMs(Date.now() + serverClockOffsetMs);
    }, 100);
    return () => clearInterval(interval);
  }, [match.status, match.id, serverClockOffsetMs, isUnlimited]);

  const parsedServerNow = Date.parse(snapshot.serverNow);
  const tickNowMs =
    match.status === 'in_progress'
      ? liveTickMs
      : Number.isFinite(parsedServerNow)
      ? parsedServerNow
      : liveTickMs;

  const liveClock = computeLiveClockMs(
    match.gameState,
    match.status,
    tickNowMs,
    isUnlimited
  );

  // Automatic server-verified timeout trigger
  useEffect(() => {
    if (match.status !== 'in_progress' || !isParticipant || isUnlimited) return;
    const activeRemaining =
      match.gameState.turn === 'w' ? liveClock.whiteMs : liveClock.blackMs;
    if (activeRemaining <= 0) {
      onClaimTimeout(match.id, chess.isInsufficientMaterial());
    }
  }, [
    match.status,
    match.id,
    match.gameState.turn,
    liveClock.whiteMs,
    liveClock.blackMs,
    isParticipant,
    isUnlimited,
    chess,
    onClaimTimeout,
  ]);

  // Sound FX on move arrival / completion
  const prevPlyRef = useRef<number>(history.length);
  const prevStatusRef = useRef<string>(match.status);

  useEffect(() => {
    if (match.status === 'completed' && prevStatusRef.current !== 'completed') {
      soundFX.playGameOver();
    } else if (history.length > prevPlyRef.current) {
      const last = history[history.length - 1];
      if (chess.inCheck()) soundFX.playCheck();
      else if (last?.flags.includes('k') || last?.flags.includes('q')) soundFX.playCastle();
      else if (last?.flags.includes('c') || last?.flags.includes('e')) soundFX.playCapture();
      else soundFX.playMove();
    }
    prevPlyRef.current = history.length;
    prevStatusRef.current = match.status;
  }, [match.status, history, chess]);

  const activePly = viewPly !== null ? Math.min(viewPly, history.length) : history.length;
  const isViewingHistory = activePly < history.length;
  const liveFen = fenHistory[activePly] ?? chess.fen();
  const isMyTurn =
    isParticipant && match.status === 'in_progress' && match.gameState.turn === myColor;

  const displayedFen = useMemo(() => {
    if (premoves.length === 0 || isMyTurn || isViewingHistory) return liveFen;
    try {
      const vChess = new Chess(chess.fen());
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
  }, [premoves, isMyTurn, isViewingHistory, liveFen, chess]);

  const displayedLastMove = useMemo(() => {
    if (activePly === 0) return null;
    const m = history[activePly - 1];
    return m ? { from: m.from, to: m.to } : null;
  }, [activePly, history]);

  const checkSquare: Square | null = useMemo(() => {
    try {
      const temp = new Chess(displayedFen);
      if (!temp.inCheck()) return null;
      const turn = temp.turn();
      const board = temp.board();
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const piece = board[r][c];
          if (piece && piece.type === 'k' && piece.color === turn) {
            return piece.square;
          }
        }
      }
    } catch {
      // ignore
    }
    return null;
  }, [displayedFen]);

  const capturedPieces = useMemo(() => {
    const empty = (): CapturedPieces => ({
      w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
      b: { p: 0, n: 0, b: 0, r: 0, q: 0 },
    });
    try {
      const start = { p: 8, n: 2, b: 2, r: 2, q: 1 };
      const board = new Chess(displayedFen).board();
      const alive = empty();
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const piece = board[r][c];
          if (piece && piece.type !== 'k') {
            alive[piece.color][piece.type]++;
          }
        }
      }
      const captured: CapturedPieces = {
        w: {
          p: Math.max(0, start.p - alive.w.p),
          n: Math.max(0, start.n - alive.w.n),
          b: Math.max(0, start.b - alive.w.b),
          r: Math.max(0, start.r - alive.w.r),
          q: Math.max(0, start.q - alive.w.q),
        },
        b: {
          p: Math.max(0, start.p - alive.b.p),
          n: Math.max(0, start.n - alive.b.n),
          b: Math.max(0, start.b - alive.b.b),
          r: Math.max(0, start.r - alive.b.r),
          q: Math.max(0, start.q - alive.b.q),
        },
      };
      const vals = { p: 1, n: 3, b: 3, r: 5, q: 9 };
      let wScore = 0;
      let bScore = 0;
      for (const t of ['p', 'n', 'b', 'r', 'q'] as const) {
        wScore += alive.w[t] * vals[t];
        bScore += alive.b[t] * vals[t];
      }
      const diff = wScore - bScore;
      return {
        captured,
        advantage: {
          color: (diff > 0 ? 'w' : diff < 0 ? 'b' : null) as PlayerColor | null,
          points: Math.abs(diff),
        },
      };
    } catch {
      return { captured: empty(), advantage: { color: null as PlayerColor | null, points: 0 } };
    }
  }, [displayedFen]);

  const cancelPremove = useCallback(() => {
    setPremoves([]);
    setPremoveStart(null);
  }, []);

  const executeAndSubmitMove = useCallback(
    async (moveInput: { from: Square; to: Square; promotion?: string }) => {
      if (submittingMove || match.status !== 'in_progress' || !isMyTurn) return;
      const evaluated = evaluateChessMove(chess.fen(), moveInput);
      if (!evaluated.valid) return;

      setSubmittingMove(true);
      setSelectedSquare(null);
      setValidMoves([]);
      try {
        await onSubmitMove({
          matchId: match.id,
          ply: match.gameState.ply + 1,
          from: moveInput.from,
          to: moveInput.to,
          promotion: evaluated.promotion,
          san: evaluated.san,
          nextFen: evaluated.nextFen,
          claimResult: evaluated.claimResult,
          claimReason: evaluated.claimReason,
        });
      } finally {
        setSubmittingMove(false);
      }
    },
    [submittingMove, match.status, match.id, match.gameState.ply, isMyTurn, chess, onSubmitMove]
  );

  // Execute queued premove when our turn arrives
  useEffect(() => {
    if (!isMyTurn || premoves.length === 0 || submittingMove) return;
    const timer = setTimeout(() => {
      const [nextPm, ...rest] = premoves;
      const legal = chess.moves({ square: nextPm.from, verbose: true });
      const matched = legal.find((m) => m.to === nextPm.to);
      if (matched) {
        setPremoves(rest);
        setPremoveStart(null);
        executeAndSubmitMove({
          from: nextPm.from,
          to: nextPm.to,
          promotion: matched.flags.includes('p') ? 'q' : undefined,
        });
      } else {
        cancelPremove();
      }
    }, 10);
    return () => clearTimeout(timer);
  }, [isMyTurn, premoves, submittingMove, chess, executeAndSubmitMove, cancelPremove]);

  const handleSquareClick = useCallback(
    (square: Square) => {
      if (!isParticipant || match.status !== 'in_progress') return;

      if (!isMyTurn) {
        const vChess = new Chess(chess.fen());
        for (const pm of premoves) {
          const piece = vChess.get(pm.from);
          if (piece) {
            vChess.remove(pm.from);
            vChess.put(piece, pm.to);
          }
        }
        const piece = vChess.get(square);
        if (premoveStart) {
          if (premoveStart === square) {
            setPremoveStart(null);
            return;
          }
          if (piece && piece.color === myColor) {
            setPremoveStart(square);
            return;
          }
          setPremoves((prev) => [...prev, { from: premoveStart, to: square }]);
          setPremoveStart(null);
          return;
        }
        if (piece && piece.color === myColor) {
          setPremoveStart(square);
          return;
        }
        if (premoves.length > 0) cancelPremove();
        return;
      }

      if (isViewingHistory) {
        setViewPly(null);
        setSelectedSquare(null);
        setValidMoves([]);
        return;
      }

      const pieceOnSq = chess.get(square);
      if (selectedSquare) {
        if (selectedSquare === square) {
          setSelectedSquare(null);
          setValidMoves([]);
          return;
        }
        const target = validMoves.find((m) => m.to === square);
        if (target) {
          if (target.flags.includes('p')) {
            setPendingPromotion({
              from: selectedSquare,
              to: square,
              color: myColor!,
            });
            return;
          }
          executeAndSubmitMove({ from: selectedSquare, to: square });
          return;
        }
        if (pieceOnSq && pieceOnSq.color === myColor) {
          setSelectedSquare(square);
          setValidMoves(chess.moves({ square, verbose: true }));
          return;
        }
        setSelectedSquare(null);
        setValidMoves([]);
        return;
      }

      if (pieceOnSq && pieceOnSq.color === myColor) {
        setSelectedSquare(square);
        setValidMoves(chess.moves({ square, verbose: true }));
      }
    },
    [
      isParticipant,
      match.status,
      isMyTurn,
      chess,
      premoves,
      premoveStart,
      myColor,
      cancelPremove,
      isViewingHistory,
      selectedSquare,
      validMoves,
      executeAndSubmitMove,
    ]
  );

  const handlePieceDrop = useCallback(
    (from: Square, to: Square) => {
      if (!isParticipant || match.status !== 'in_progress') return;

      if (!isMyTurn) {
        if (from !== to) {
          const vChess = new Chess(chess.fen());
          for (const pm of premoves) {
            const p = vChess.get(pm.from);
            if (p) {
              vChess.remove(pm.from);
              vChess.put(p, pm.to);
            }
          }
          const piece = vChess.get(from);
          if (piece && piece.color === myColor) {
            setPremoves((prev) => [...prev, { from, to }]);
            setPremoveStart(null);
          }
        }
        return;
      }

      if (isViewingHistory) {
        setViewPly(null);
        return;
      }

      const legal = chess.moves({ square: from, verbose: true });
      const target = legal.find((m) => m.to === to);
      if (target) {
        if (target.flags.includes('p')) {
          setPendingPromotion({ from, to, color: myColor! });
        } else {
          executeAndSubmitMove({ from, to });
        }
      }
    },
    [
      isParticipant,
      match.status,
      isMyTurn,
      chess,
      premoves,
      myColor,
      isViewingHistory,
      executeAndSubmitMove,
    ]
  );

  // History keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        document.activeElement &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setViewPly((prev) => Math.max(0, (prev ?? history.length) - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setViewPly((prev) => {
          const next = Math.min(history.length, (prev ?? history.length) + 1);
          return next >= history.length ? null : next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [history.length]);

  const oppHealth = opponentPlayer
    ? getConnectionHealth(
        opponentPlayer.lastSeenAt,
        tickNowMs,
        tournament.forfeitGraceSeconds
      )
    : null;

  const incomingDrawOffer =
    isParticipant &&
    match.status === 'in_progress' &&
    match.gameState.drawOfferBy !== null &&
    match.gameState.drawOfferBy !== myColor;

  const outgoingDrawOffer =
    isParticipant &&
    match.status === 'in_progress' &&
    match.gameState.drawOfferBy === myColor;

  const matchLabel =
    match.matchType === 'final'
      ? match.tiebreakAttempt > 1
        ? `Championship Final • Tiebreak Game ${match.tiebreakAttempt}`
        : 'Championship Final'
      : match.matchType === 'playoff'
      ? `Qualification Playoff • Game ${roundObj?.roundNumber ?? 1}`
      : `Swiss Round ${roundObj?.roundNumber ?? tournament.currentRound} of ${tournament.totalRounds} • Board ${match.boardNumber}`;

  const getSideName = (col: PlayerColor) => {
    const p = col === 'w' ? whitePlayer : blackPlayer;
    const base = p?.displayName ?? (col === 'w' ? 'White' : 'Black');
    if (p?.playerId === myPlayerId) return `${base} (You)`;
    return base;
  };

  return (
    <div className="trn-match-shell">
      {/* Match Classification Header */}
      <div
        className={`trn-match-banner ${
          match.matchType === 'final'
            ? 'final'
            : match.matchType === 'playoff'
            ? 'playoff'
            : 'swiss'
        }`}
      >
        <div className="trn-match-banner-left">
          {match.matchType === 'final' ? (
            <Crown size={18} />
          ) : (
            <Swords size={18} />
          )}
          <span className="trn-match-banner-title">{matchLabel}</span>
          {!isParticipant && (
            <span className="trn-spectator-pill">
              <Eye size={13} /> Spectating
            </span>
          )}
        </div>
        <div className="trn-match-banner-right">
          <span>
            Round Progress: <strong>{completedInRound}/{roundMatches.length}</strong> completed
          </span>
        </div>
      </div>

      {/* Opponent Disconnection Grace Period Alert */}
      {isParticipant &&
        match.status === 'in_progress' &&
        oppHealth &&
        oppHealth.status !== 'connected' && (
          <div className="trn-disconnect-alert" role="status">
            <div className="trn-disconnect-info">
              <WifiOff size={16} />
              <span>
                {oppHealth.graceRemainingSeconds > 0
                  ? `${opponentPlayer?.displayName} appears offline — ${oppHealth.graceRemainingSeconds}s grace period remaining before forfeit eligibility.`
                  : `${opponentPlayer?.displayName} has exceeded the ${tournament.forfeitGraceSeconds}s reconnection grace period.`}
              </span>
            </div>
            {oppHealth.graceRemainingSeconds === 0 && (
              <button
                type="button"
                className="trn-danger-btn compact"
                disabled={busy}
                onClick={() => onClaimDisconnectForfeit(match.id)}
              >
                Claim Disconnect Forfeit
              </button>
            )}
          </div>
        )}

      <div className="game-workspace trn-board-workspace">
        <div className="board-stage">
          {isViewingHistory && (
            <div className="history-review-banner">
              <span>
                Viewing move {activePly} of {history.length}
              </span>
              <button
                type="button"
                className="history-return-btn"
                onClick={() => setViewPly(null)}
              >
                Return to Live Board
              </button>
            </div>
          )}

          <PlayerCard
            color={topColor}
            name={getSideName(topColor)}
            isTurn={match.status === 'in_progress' && match.gameState.turn === topColor}
            timeDisplay={
              isUnlimited
                ? '∞'
                : formatClockMs(topColor === 'w' ? liveClock.whiteMs : liveClock.blackMs)
            }
            isLowTime={
              !isUnlimited &&
              (topColor === 'w' ? liveClock.whiteMs : liveClock.blackMs) <= 20000 &&
              (topColor === 'w' ? liveClock.whiteMs : liveClock.blackMs) > 0
            }
            isUnlimited={isUnlimited}
            captured={capturedPieces.captured}
            advantage={capturedPieces.advantage}
          />

          <div className={`mp-board-wrapper ${!isMyTurn ? 'opponent-turn' : ''}`}>
            <ChessBoard
              fen={displayedFen}
              orientation={orientation}
              selectedSquare={isMyTurn ? selectedSquare : null}
              validMoves={isMyTurn ? validMoves : []}
              lastMove={displayedLastMove}
              checkSquare={checkSquare}
              onSquareClick={handleSquareClick}
              onPieceDrop={handlePieceDrop}
              premove={premoves[0] ?? null}
              premoves={premoves}
              premoveStartSquare={premoveStart}
              onPremoveCancel={cancelPremove}
            />
          </div>

          <PlayerCard
            color={bottomColor}
            name={getSideName(bottomColor)}
            isTurn={match.status === 'in_progress' && match.gameState.turn === bottomColor}
            timeDisplay={
              isUnlimited
                ? '∞'
                : formatClockMs(bottomColor === 'w' ? liveClock.whiteMs : liveClock.blackMs)
            }
            isLowTime={
              !isUnlimited &&
              (bottomColor === 'w' ? liveClock.whiteMs : liveClock.blackMs) <= 20000 &&
              (bottomColor === 'w' ? liveClock.whiteMs : liveClock.blackMs) > 0
            }
            isUnlimited={isUnlimited}
            captured={capturedPieces.captured}
            advantage={capturedPieces.advantage}
          />
        </div>

        <aside className="side-panel">
          {/* Turn / Match Result Banner */}
          <div className={`turn-status-banner ${isMyTurn ? 'my-turn-banner' : ''}`}>
            <div className="status-text">
              {match.status === 'completed'
                ? match.result === 'draw'
                  ? 'Match Drawn (½ - ½)'
                  : `${
                      match.result === 'white'
                        ? whitePlayer?.displayName ?? 'White'
                        : blackPlayer?.displayName ?? 'Black'
                    } Won`
                : isParticipant
                ? isMyTurn
                  ? 'Your Turn to Move'
                  : `Waiting for ${opponentPlayer?.displayName ?? 'Opponent'}...`
                : `${match.gameState.turn === 'w' ? 'White' : 'Black'} to Move`}
            </div>
            {checkSquare && match.status === 'in_progress' && (
              <div className="status-badge-check">Check!</div>
            )}
          </div>

          <MoveHistory
            history={history}
            currentPly={activePly}
            onSelectMove={(ply) => setViewPly(ply >= history.length ? null : ply)}
            onFirstMove={() => setViewPly(0)}
            onPrevMove={() => setViewPly(Math.max(0, activePly - 1))}
            onNextMove={() => {
              const next = activePly + 1;
              setViewPly(next >= history.length ? null : next);
            }}
            onLastMove={() => setViewPly(null)}
          />

          {isParticipant && match.status === 'in_progress' && (
            <div className="game-actions-card">
              {outgoingDrawOffer && (
                <div className="draw-offered-status">
                  Draw offered. Waiting for opponent...
                </div>
              )}

              {incomingDrawOffer && (
                <div className="confirm-box">
                  <div className="confirm-text">
                    {opponentPlayer?.displayName ?? 'Opponent'} offered a draw.
                  </div>
                  <div className="confirm-buttons">
                    <button
                      type="button"
                      className="confirm-btn yes"
                      onClick={() => onRespondDraw(match.id, true)}
                    >
                      <Check size={13} /> Accept Draw
                    </button>
                    <button
                      type="button"
                      className="confirm-btn no"
                      onClick={() => onRespondDraw(match.id, false)}
                    >
                      <X size={13} /> Decline
                    </button>
                  </div>
                </div>
              )}

              {!showResignConfirm ? (
                <div className="secondary-actions-row">
                  <button
                    type="button"
                    className="secondary-action-btn"
                    disabled={outgoingDrawOffer || history.length === 0 || busy}
                    onClick={() => onOfferDraw(match.id)}
                  >
                    <Handshake size={15} />
                    <span>Offer Draw</span>
                  </button>
                  <button
                    type="button"
                    className="secondary-action-btn danger"
                    disabled={busy}
                    onClick={() => setShowResignConfirm(true)}
                  >
                    <Flag size={15} />
                    <span>Resign</span>
                  </button>
                </div>
              ) : (
                <div className="confirm-box">
                  <div className="confirm-text">
                    <AlertTriangle size={14} /> Resign this tournament match?
                  </div>
                  <div className="confirm-buttons">
                    <button
                      type="button"
                      className="confirm-btn yes"
                      disabled={busy}
                      onClick={() => {
                        setShowResignConfirm(false);
                        onResign(match.id);
                      }}
                    >
                      Confirm Resign
                    </button>
                    <button
                      type="button"
                      className="confirm-btn no"
                      onClick={() => setShowResignConfirm(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {match.status === 'completed' && (
            <div className="game-actions-card">
              <div className="trn-completed-summary">
                Result:{' '}
                <strong>
                  {match.result === 'white'
                    ? '1 - 0 (White Wins)'
                    : match.result === 'black'
                    ? '0 - 1 (Black Wins)'
                    : '½ - ½ (Draw)'}
                </strong>
                {match.resultReason && (
                  <span className="trn-reason-chip">
                    {match.resultReason.replace(/_/g, ' ')}
                  </span>
                )}
              </div>
              {history.length > 0 && (
                <button
                  type="button"
                  className="primary-action-btn"
                  onClick={() => onReviewMatch(match)}
                >
                  <BarChart2 size={16} />
                  <span>Inspect in Game Review</span>
                </button>
              )}
            </div>
          )}
        </aside>
      </div>

      {pendingPromotion && (
        <PromotionModal
          color={pendingPromotion.color}
          onSelect={(piece) => {
            const p = pendingPromotion;
            setPendingPromotion(null);
            executeAndSubmitMove({ from: p.from, to: p.to, promotion: piece });
          }}
          onCancel={() => {
            setPendingPromotion(null);
            setSelectedSquare(null);
            setValidMoves([]);
          }}
        />
      )}
    </div>
  );
};
