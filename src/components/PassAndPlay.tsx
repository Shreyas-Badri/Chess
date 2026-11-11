import { useState, useEffect } from 'react';
import type { Square } from 'chess.js';
import { useChessGame } from '../hooks/useChessGame';
import { useChessTimer } from '../hooks/useChessTimer';
import { ChessBoard } from './ChessBoard';
import { PlayerCard } from './PlayerCard';
import { MoveHistory } from './MoveHistory';
import { PromotionModal } from './PromotionModal';
import { TimeControlSelector } from './TimeControlSelector';
import { GameOverModal } from './GameOverModal';
import { GameReviewView } from './GameReview/GameReviewView';
import { type TimeControl, TIME_CONTROL_PRESETS } from '../types/chess';
import { soundFX } from '../utils/audio';
import {
  RotateCcw,
  Volume2,
  VolumeX,
  Clock,
  Flag,
  Handshake,
  PlusCircle,
  Maximize,
  Minimize,
  Eye,
  EyeOff,
  Columns,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Home,
} from 'lucide-react';
import '../App.css';

interface PassAndPlayProps {
  onBackToMenu: () => void;
}

export function PassAndPlay({ onBackToMenu }: PassAndPlayProps) {
  const [timeControl, setTimeControl] = useState<TimeControl>(TIME_CONTROL_PRESETS[0]); // Default: Unlimited
  const [showTcModal, setShowTcModal] = useState<boolean>(false);
  const [showResignConfirm, setShowResignConfirm] = useState<boolean>(false);
  const [showDrawConfirm, setShowDrawConfirm] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  // Modes: Fullscreen, Focus Mode, Dual Boards
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isFocusMode, setIsFocusMode] = useState<boolean>(false);
  const [isDualBoard, setIsDualBoard] = useState<boolean>(false);
  const [dualBoardPosition, setDualBoardPosition] = useState<'white-left' | 'black-left'>('white-left');
  const [isReviewing, setIsReviewing] = useState<boolean>(false);

  const game = useChessGame();

  const isGameActive = !game.gameOver.isOver;
  const hasStarted = game.history.length > 0;

  const timer = useChessTimer({
    timeControl,
    activeColor: game.activeColor,
    isGameActive,
    hasStarted,
    onTimeout: (timedOutColor) => game.handleTimeout(timedOutColor),
  });

  // Track Fullscreen state
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  // Keyboard navigation for move history (Left/Right arrow keys)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)
      ) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        game.goToPrevMove();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        game.goToNextMove();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        game.goToFirstMove();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        game.goToLastMove();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [game]);

  // Handle square clicks
  const handleSquareClick = (square: Square) => {
    const res = game.handleSquareClick(square);
    if (res.success && res.mover) {
      timer.addIncrement(res.mover);
    }
  };

  // Handle drag and drop piece move
  const handlePieceDrop = (from: Square, to: Square) => {
    if (game.gameOver.isOver) return;

    // If viewing history, snap back to live move
    if (game.isViewingHistory) {
      game.goToLastMove();
      return;
    }

    // Check if move is valid
    const legalMoves = game.chess.moves({ square: from, verbose: true });
    const targetMove = legalMoves.find((m) => m.to === to);

    if (targetMove) {
      if (targetMove.flags.includes('p')) {
        // Trigger promotion staging
        game.handleSquareClick(from);
        game.handleSquareClick(to);
      } else {
        const res = game.executeMove({ from, to });
        if (res.success && res.mover) {
          timer.addIncrement(res.mover);
        }
      }
    }
  };

  // Finish promotion
  const handleCompletePromotion = (piece: 'q' | 'r' | 'b' | 'n') => {
    const res = game.completePromotion(piece);
    if (res.success && res.mover) {
      timer.addIncrement(res.mover);
    }
  };

  // Sound toggle
  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    soundFX.setEnabled(next);
  };

  // Start a new game
  const handleStartNewGame = (newTc?: TimeControl) => {
    const tcToUse = newTc || timeControl;
    game.resetGame();
    timer.resetTimer(tcToUse);
    setShowResignConfirm(false);
    setShowDrawConfirm(false);
    setIsReviewing(false);
  };

  // Top and bottom player orientation mapping for single board
  const topColor = game.orientation === 'w' ? 'b' : 'w';
  const bottomColor = game.orientation === 'w' ? 'w' : 'b';

  // Render White perspective board column
  const renderWhiteBoardColumn = () => (
    <div className="dual-board-column" key="white-board-col">
      <div className="dual-board-header">
        <span className="dual-board-title">⚪ White Perspective</span>
        <button
          type="button"
          className="dual-swap-btn"
          onClick={() => setDualBoardPosition((prev) => (prev === 'white-left' ? 'black-left' : 'white-left'))}
          title="Swap Left and Right Boards"
        >
          <ArrowLeftRight size={13} />
          <span>Swap</span>
        </button>
      </div>

      <PlayerCard
        color="b"
        name="Black"
        isTurn={game.activeColor === 'b' && isGameActive}
        timeDisplay={timer.formatTime('b')}
        isLowTime={timer.isLowTime('b')}
        isUnlimited={timeControl.isUnlimited}
        captured={game.capturedPieces.captured}
        advantage={game.capturedPieces.advantage}
      />

      <ChessBoard
        fen={game.fen}
        orientation="w"
        selectedSquare={game.selectedSquare}
        validMoves={game.validMoves}
        lastMove={game.lastMove}
        checkSquare={game.checkSquare}
        onSquareClick={handleSquareClick}
        onPieceDrop={handlePieceDrop}
      />

      <PlayerCard
        color="w"
        name="White"
        isTurn={game.activeColor === 'w' && isGameActive}
        timeDisplay={timer.formatTime('w')}
        isLowTime={timer.isLowTime('w')}
        isUnlimited={timeControl.isUnlimited}
        captured={game.capturedPieces.captured}
        advantage={game.capturedPieces.advantage}
      />
    </div>
  );

  // Render Black perspective board column
  const renderBlackBoardColumn = () => (
    <div className="dual-board-column" key="black-board-col">
      <div className="dual-board-header">
        <span className="dual-board-title">⚫ Black Perspective</span>
        <button
          type="button"
          className="dual-swap-btn"
          onClick={() => setDualBoardPosition((prev) => (prev === 'white-left' ? 'black-left' : 'white-left'))}
          title="Swap Left and Right Boards"
        >
          <ArrowLeftRight size={13} />
          <span>Swap</span>
        </button>
      </div>

      <PlayerCard
        color="w"
        name="White"
        isTurn={game.activeColor === 'w' && isGameActive}
        timeDisplay={timer.formatTime('w')}
        isLowTime={timer.isLowTime('w')}
        isUnlimited={timeControl.isUnlimited}
        captured={game.capturedPieces.captured}
        advantage={game.capturedPieces.advantage}
      />

      <ChessBoard
        fen={game.fen}
        orientation="b"
        selectedSquare={game.selectedSquare}
        validMoves={game.validMoves}
        lastMove={game.lastMove}
        checkSquare={game.checkSquare}
        onSquareClick={handleSquareClick}
        onPieceDrop={handlePieceDrop}
      />

      <PlayerCard
        color="b"
        name="Black"
        isTurn={game.activeColor === 'b' && isGameActive}
        timeDisplay={timer.formatTime('b')}
        isLowTime={timer.isLowTime('b')}
        isUnlimited={timeControl.isUnlimited}
        captured={game.capturedPieces.captured}
        advantage={game.capturedPieces.advantage}
      />
    </div>
  );

  if (isReviewing) {
    return (
      <GameReviewView
        moves={game.history.map((m) => ({ from: m.from, to: m.to, promotion: m.promotion }))}
        initialFen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
        whitePlayerName="White"
        blackPlayerName="Black"
        resultTitle={
          game.gameOver.message ||
          (game.gameOver.winner === 'draw'
            ? 'Game Drawn'
            : `${game.gameOver.winner === 'w' ? 'White' : 'Black'} Won`)
        }
        playerColor={game.orientation}
        onBack={() => setIsReviewing(false)}
      />
    );
  }

  return (
    <div className={`chess-app ${isFocusMode ? 'focus-mode' : ''}`}>
      {/* Floating Toolbar when in Focus Mode */}
      {isFocusMode && (
        <div className="focus-floating-bar">
          <button
            type="button"
            className="focus-bar-btn"
            onClick={onBackToMenu}
            title="Return to Main Menu"
          >
            <Home size={16} />
            <span>Menu</span>
          </button>
          <button
            type="button"
            className="focus-bar-btn"
            onClick={game.goToPrevMove}
            disabled={game.currentPly === 0}
            title="Previous Move (Left Arrow)"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="focus-bar-btn"
            onClick={game.goToNextMove}
            disabled={game.currentPly >= game.history.length}
            title="Next Move (Right Arrow)"
          >
            <ChevronRight size={16} />
          </button>
          <button
            type="button"
            className="focus-bar-btn"
            onClick={() => setIsDualBoard(!isDualBoard)}
            title={isDualBoard ? 'Single Board' : 'Dual Boards Side-by-Side'}
          >
            <Columns size={16} />
          </button>
          <button
            type="button"
            className="focus-bar-btn"
            onClick={toggleSound}
            title={soundEnabled ? 'Mute' : 'Unmute'}
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
          <button
            type="button"
            className="focus-bar-btn exit-focus"
            onClick={() => setIsFocusMode(false)}
            title="Exit Focus Mode"
          >
            <EyeOff size={16} />
            <span>Exit Focus</span>
          </button>
        </div>
      )}

      {/* Header (Hidden in Focus Mode) */}
      <header className="app-header">
        <div className="logo-section">
          <button
            type="button"
            className="back-menu-btn"
            onClick={onBackToMenu}
            title="Back to Main Menu"
          >
            <Home size={16} />
            <span>Menu</span>
          </button>
          <div className="logo-icon">♟</div>
          <h1 className="app-title">Chess Pass & Play</h1>
        </div>

        <div className="header-actions">
          {/* Dual Board Toggle */}
          <button
            type="button"
            className={`header-btn ${isDualBoard ? 'tc-btn' : ''}`}
            onClick={() => setIsDualBoard(!isDualBoard)}
            title="Toggle Dual Side-by-Side Chessboards"
          >
            <Columns size={16} />
            <span>{isDualBoard ? 'Dual Boards' : 'Single Board'}</span>
          </button>

          {/* Focus Mode Toggle */}
          <button
            type="button"
            className="header-btn"
            onClick={() => setIsFocusMode(true)}
            title="Enter Focus Mode (Chess.com Style)"
          >
            <Eye size={16} />
            <span>Focus</span>
          </button>

          {/* Fullscreen Toggle */}
          <button
            type="button"
            className="header-btn"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
          </button>

          {/* Time Control Button */}
          <button
            type="button"
            className="header-btn tc-btn"
            onClick={() => setShowTcModal(true)}
            title="Change Time Control"
          >
            <Clock size={16} />
            <span>{timeControl.name}</span>
          </button>

          {/* Sound Toggle */}
          <button
            type="button"
            className="header-btn"
            onClick={toggleSound}
            title={soundEnabled ? 'Mute Sound' : 'Enable Sound'}
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
        </div>
      </header>

      {/* Main Game Workspace */}
      <main className="game-workspace">
        {/* Dual Boards Mode */}
        {isDualBoard ? (
          <div className="dual-boards-wrapper">
            {/* History Review Banner if reviewing past moves */}
            {game.isViewingHistory && (
              <div className="history-review-banner">
                <span>Viewing move {game.currentPly} of {game.history.length}</span>
                <button
                  type="button"
                  className="history-return-btn"
                  onClick={game.goToLastMove}
                >
                  Return to Live Game
                </button>
              </div>
            )}

            <div className="dual-boards-container">
              {dualBoardPosition === 'white-left'
                ? [renderWhiteBoardColumn(), renderBlackBoardColumn()]
                : [renderBlackBoardColumn(), renderWhiteBoardColumn()]}
            </div>
          </div>
        ) : (
          /* Single Board Stage */
          <div className="board-stage">
            {/* History Review Banner if reviewing past moves */}
            {game.isViewingHistory && (
              <div className="history-review-banner">
                <span>Viewing move {game.currentPly} of {game.history.length}</span>
                <button
                  type="button"
                  className="history-return-btn"
                  onClick={game.goToLastMove}
                >
                  Return to Live Game
                </button>
              </div>
            )}

            {/* Top Player Card */}
            <PlayerCard
              color={topColor}
              name={topColor === 'w' ? 'White' : 'Black'}
              isTurn={game.activeColor === topColor && isGameActive}
              timeDisplay={timer.formatTime(topColor)}
              isLowTime={timer.isLowTime(topColor)}
              isUnlimited={timeControl.isUnlimited}
              captured={game.capturedPieces.captured}
              advantage={game.capturedPieces.advantage}
            />

            {/* Interactive 8x8 Chessboard */}
            <ChessBoard
              fen={game.fen}
              orientation={game.orientation}
              selectedSquare={game.selectedSquare}
              validMoves={game.validMoves}
              lastMove={game.lastMove}
              checkSquare={game.checkSquare}
              onSquareClick={handleSquareClick}
              onPieceDrop={handlePieceDrop}
            />

            {/* Bottom Player Card */}
            <PlayerCard
              color={bottomColor}
              name={bottomColor === 'w' ? 'White' : 'Black'}
              isTurn={game.activeColor === bottomColor && isGameActive}
              timeDisplay={timer.formatTime(bottomColor)}
              isLowTime={timer.isLowTime(bottomColor)}
              isUnlimited={timeControl.isUnlimited}
              captured={game.capturedPieces.captured}
              advantage={game.capturedPieces.advantage}
            />

            {/* Board Action Bar: Auto-flip Toggle & Manual Flip */}
            <div className="board-controls-bar">
              <div
                className="control-toggle-group"
                onClick={() => game.setAutoFlip(!game.autoFlip)}
                title="When enabled, the board rotates automatically after each turn so the active player is at the bottom"
              >
                <div className={`toggle-switch ${game.autoFlip ? 'on' : ''}`}>
                  <div className="toggle-knob" />
                </div>
                <span className="toggle-label">Turn board after each turn</span>
              </div>

              <div className="board-action-buttons">
                <button
                  type="button"
                  className="icon-action-btn"
                  onClick={game.toggleOrientation}
                  title="Manually Flip Board View"
                >
                  <RotateCcw size={17} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Right Side Panel: Turn info, Move History, Actions (Hidden in Focus Mode) */}
        {!isFocusMode && (
          <aside className="side-panel">
            {/* Turn Alert Banner */}
            <div className="turn-status-banner">
              <div className="status-text">
                {game.gameOver.isOver
                  ? 'Game Finished'
                  : `${game.activeColor === 'w' ? 'White' : 'Black'} to move`}
              </div>
              {game.isCheck && !game.gameOver.isOver && (
                <div className="status-badge-check">Check!</div>
              )}
            </div>

            {/* Algebraic Move History with Interactive Navigation */}
            <MoveHistory
              history={game.history}
              currentPly={game.currentPly}
              onSelectMove={game.goToMove}
              onFirstMove={game.goToFirstMove}
              onPrevMove={game.goToPrevMove}
              onNextMove={game.goToNextMove}
              onLastMove={game.goToLastMove}
            />

            {/* Game Controls & Actions */}
            <div className="game-actions-card">
              <button
                type="button"
                className="primary-action-btn"
                onClick={() => handleStartNewGame()}
              >
                <PlusCircle size={17} />
                <span>New Game</span>
              </button>

              {!showResignConfirm && !showDrawConfirm && (
                <div className="secondary-actions-row">
                  <button
                    type="button"
                    className="secondary-action-btn"
                    onClick={() => setShowDrawConfirm(true)}
                    disabled={!isGameActive || !hasStarted}
                  >
                    <Handshake size={15} />
                    <span>Offer Draw</span>
                  </button>

                  <button
                    type="button"
                    className="secondary-action-btn danger"
                    onClick={() => setShowResignConfirm(true)}
                    disabled={!isGameActive || !hasStarted}
                  >
                    <Flag size={15} />
                    <span>Resign</span>
                  </button>
                </div>
              )}

              {/* Confirm Draw */}
              {showDrawConfirm && (
                <div className="confirm-box">
                  <div className="confirm-text">Agree to a draw?</div>
                  <div className="confirm-buttons">
                    <button
                      type="button"
                      className="confirm-btn yes"
                      onClick={() => {
                        game.agreeDraw();
                        setShowDrawConfirm(false);
                      }}
                    >
                      Accept Draw
                    </button>
                    <button
                      type="button"
                      className="confirm-btn no"
                      onClick={() => setShowDrawConfirm(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Confirm Resign */}
              {showResignConfirm && (
                <div className="confirm-box">
                  <div className="confirm-text">
                    Resign as {game.activeColor === 'w' ? 'White' : 'Black'}?
                  </div>
                  <div className="confirm-buttons">
                    <button
                      type="button"
                      className="confirm-btn yes"
                      onClick={() => {
                        game.resign(game.activeColor);
                        setShowResignConfirm(false);
                      }}
                    >
                      Resign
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
          </aside>
        )}
      </main>

      {/* Pawn Promotion Modal */}
      {game.pendingPromotion && (
        <PromotionModal
          color={game.pendingPromotion.color}
          onSelect={handleCompletePromotion}
          onCancel={game.cancelPromotion}
        />
      )}

      {/* Time Control Selector Modal */}
      {showTcModal && (
        <TimeControlSelector
          currentTc={timeControl}
          onSelect={(selectedTc) => {
            setTimeControl(selectedTc);
            handleStartNewGame(selectedTc);
          }}
          onClose={() => setShowTcModal(false)}
        />
      )}

      {/* Game Over Modal */}
      {game.gameOver.isOver && !isReviewing && (
        <GameOverModal
          gameOver={game.gameOver}
          onRematch={() => handleStartNewGame()}
          onChangeSettings={() => {
            handleStartNewGame();
            setShowTcModal(true);
          }}
          onReviewGame={() => setIsReviewing(true)}
        />
      )}
    </div>
  );
}
