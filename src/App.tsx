import { useState } from 'react';
import type { Square } from 'chess.js';
import { useChessGame } from './hooks/useChessGame';
import { useChessTimer } from './hooks/useChessTimer';
import { ChessBoard } from './components/ChessBoard';
import { PlayerCard } from './components/PlayerCard';
import { MoveHistory } from './components/MoveHistory';
import { PromotionModal } from './components/PromotionModal';
import { TimeControlSelector } from './components/TimeControlSelector';
import { GameOverModal } from './components/GameOverModal';
import { type TimeControl, TIME_CONTROL_PRESETS } from './types/chess';
import { soundFX } from './utils/audio';
import {
  RotateCcw,
  Volume2,
  VolumeX,
  Clock,
  Flag,
  Handshake,
  PlusCircle,
} from 'lucide-react';
import './App.css';

export function App() {
  const [timeControl, setTimeControl] = useState<TimeControl>(TIME_CONTROL_PRESETS[0]); // Default: Unlimited
  const [showTcModal, setShowTcModal] = useState<boolean>(false);
  const [showResignConfirm, setShowResignConfirm] = useState<boolean>(false);
  const [showDrawConfirm, setShowDrawConfirm] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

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
  };

  // Top and bottom player orientation mapping
  // If orientation === 'w', White is bottom, Black is top
  // If orientation === 'b', Black is bottom, White is top
  const topColor = game.orientation === 'w' ? 'b' : 'w';
  const bottomColor = game.orientation === 'w' ? 'w' : 'b';

  return (
    <div className="chess-app">
      {/* Header */}
      <header className="app-header">
        <div className="logo-section">
          <div className="logo-icon">♟</div>
          <h1 className="app-title">Chess Pass & Play</h1>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="header-btn tc-btn"
            onClick={() => setShowTcModal(true)}
            title="Change Time Control"
          >
            <Clock size={16} />
            <span>{timeControl.name}</span>
          </button>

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
        {/* Chessboard Section */}
        <div className="board-stage">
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

        {/* Right Side Panel: Turn info, Move History, Actions */}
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

          {/* Algebraic Move History */}
          <MoveHistory history={game.history} />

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
      {game.gameOver.isOver && (
        <GameOverModal
          gameOver={game.gameOver}
          onRematch={() => handleStartNewGame()}
          onChangeSettings={() => {
            handleStartNewGame();
            setShowTcModal(true);
          }}
        />
      )}
    </div>
  );
}

export default App;
