import React, { useState, useEffect } from 'react';
import { useMultiplayerGame, type HostColorPreference } from '../hooks/useMultiplayerGame';
import { ChessBoard } from './ChessBoard';
import { PlayerCard } from './PlayerCard';
import { MoveHistory } from './MoveHistory';
import { PromotionModal } from './PromotionModal';
import { GameOverModal } from './GameOverModal';
import { GameReviewView } from './GameReview/GameReviewView';
import { TIME_CONTROL_PRESETS, type TimeControl } from '../types/chess';
import { soundFX } from '../utils/audio';
import {
  Home,
  Copy,
  Check,
  Flag,
  Handshake,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Radio,
  Clock,
  Sparkles,
  Shuffle,
  Shield,
  AlertCircle,
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import './MultiplayerGame.css';

interface MultiplayerGameProps {
  onBackToMenu: () => void;
}

export const MultiplayerGame: React.FC<MultiplayerGameProps> = ({ onBackToMenu }) => {
  const mp = useMultiplayerGame();
  const { state } = mp;

  // Lobby UI state
  const [activeTab, setActiveTab] = useState<'create' | 'join'>('create');
  const [selectedTc, setSelectedTc] = useState<TimeControl>(TIME_CONTROL_PRESETS[0]);
  const [selectedColorPref, setSelectedColorPref] = useState<HostColorPreference>('random');
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [joinError, setJoinError] = useState<string>('');
  const [copiedCode, setCopiedCode] = useState<boolean>(false);

  // In-game UI state
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isFocusMode, setIsFocusMode] = useState<boolean>(false);
  const [showResignConfirm, setShowResignConfirm] = useState<boolean>(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState<boolean>(false);
  const [isReviewing, setIsReviewing] = useState<boolean>(false);

  // Fullscreen tracking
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

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    soundFX.setEnabled(next);
  };

  const handleCopyCode = () => {
    if (state.roomCode) {
      navigator.clipboard.writeText(state.roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const handleCreateRoom = () => {
    mp.createRoom(selectedTc, selectedColorPref);
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError('');
    mp.joinRoom(joinCodeInput.trim(), (err) => {
      setJoinError(err);
    });
  };

  // Keyboard navigation for move history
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
        mp.goToPrevMove();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        mp.goToNextMove();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        mp.goToFirstMove();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        mp.goToLastMove();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mp]);

  // When a new match starts, dismiss review
  useEffect(() => {
    if (state.gameStatus === 'playing') {
      setIsReviewing(false);
    }
  }, [state.gameStatus]);

  if (isReviewing) {
    return (
      <GameReviewView
        moves={mp.history.map((m) => ({ from: m.from, to: m.to, promotion: m.promotion }))}
        initialFen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
        whitePlayerName={mp.state.myColor === 'w' ? 'You (White)' : 'Opponent (White)'}
        blackPlayerName={mp.state.myColor === 'b' ? 'You (Black)' : 'Opponent (Black)'}
        resultTitle={
          mp.gameOver.message ||
          (mp.gameOver.winner === 'draw'
            ? 'Game Drawn'
            : `${mp.gameOver.winner === 'w' ? 'White' : 'Black'} Won`)
        }
        playerColor={mp.state.myColor || 'w'}
        onBack={() => setIsReviewing(false)}
      />
    );
  }

  // If in Lobby (idle or waiting for opponent)
  if (state.gameStatus === 'idle' || (state.gameStatus === 'waiting_for_opponent' && !state.opponentConnected)) {
    return (
      <div className="mp-lobby-container">
        <header className="mp-header">
          <button type="button" className="back-menu-btn" onClick={onBackToMenu} title="Return to Menu">
            <Home size={16} />
            <span>Menu</span>
          </button>
          <div className="mp-header-title">
            <Radio size={18} className="live-icon" />
            <span>Online Multiplayer</span>
          </div>
          <div className="mp-header-spacer" />
        </header>

        <main className="mp-lobby-main">
          {state.gameStatus === 'waiting_for_opponent' ? (
            /* Waiting for Opponent Card */
            <div className="mp-waiting-card">
              <div className="waiting-spinner-ring" />
              <h2 className="waiting-title">Room Created!</h2>
              <p className="waiting-subtitle">
                Share this 3-digit code with your opponent so they can join:
              </p>

              <div className="room-code-display-box" onClick={handleCopyCode} title="Click to copy code">
                <span className="room-code-digits">{state.roomCode}</span>
                <button type="button" className="copy-code-btn">
                  {copiedCode ? <Check size={18} /> : <Copy size={18} />}
                  <span>{copiedCode ? 'Copied!' : 'Copy Code'}</span>
                </button>
              </div>

              <div className="waiting-details-pill">
                <span>Time Control: <strong>{state.timeControl.name}</strong></span>
                <span>•</span>
                <span>
                  Color Preference:{' '}
                  <strong>
                    {state.hostColorPref === 'w'
                      ? 'White ⚪'
                      : state.hostColorPref === 'b'
                      ? 'Black ⚫'
                      : 'Random 🎲'}
                  </strong>
                </span>
              </div>

              <p className="waiting-hint">
                Waiting for player 2 to enter code <strong>{state.roomCode}</strong> and join...
              </p>

              <button
                type="button"
                className="cancel-waiting-btn"
                onClick={mp.leaveRoom}
              >
                Cancel Room
              </button>
            </div>
          ) : (
            /* Lobby Tab Cards: Create vs Join */
            <div className="mp-lobby-card">
              <div className="lobby-tabs-header">
                <button
                  type="button"
                  className={`lobby-tab-btn ${activeTab === 'create' ? 'active' : ''}`}
                  onClick={() => {
                    setActiveTab('create');
                    setJoinError('');
                  }}
                >
                  <Sparkles size={16} />
                  <span>Create Room</span>
                </button>
                <button
                  type="button"
                  className={`lobby-tab-btn ${activeTab === 'join' ? 'active' : ''}`}
                  onClick={() => {
                    setActiveTab('join');
                    setJoinError('');
                  }}
                >
                  <Radio size={16} />
                  <span>Join with Code</span>
                </button>
              </div>

              {activeTab === 'create' ? (
                /* Tab 1: Create Room */
                <div className="tab-pane create-room-pane">
                  {/* Time Control selection */}
                  <div className="lobby-section">
                    <label className="lobby-label">
                      <Clock size={15} />
                      <span>Select Time Control</span>
                    </label>
                    <div className="tc-options-grid">
                      {TIME_CONTROL_PRESETS.map((tc) => (
                        <button
                          key={tc.id}
                          type="button"
                          className={`tc-pill-btn ${selectedTc.id === tc.id ? 'active' : ''}`}
                          onClick={() => setSelectedTc(tc)}
                        >
                          {tc.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Color Preference selection */}
                  <div className="lobby-section">
                    <label className="lobby-label">
                      <Shuffle size={15} />
                      <span>Your Color Choice</span>
                    </label>
                    <div className="color-pref-grid">
                      <button
                        type="button"
                        className={`color-pref-btn ${selectedColorPref === 'w' ? 'active' : ''}`}
                        onClick={() => setSelectedColorPref('w')}
                      >
                        <div className="color-circle white" />
                        <span>White (1st Move)</span>
                      </button>
                      <button
                        type="button"
                        className={`color-pref-btn ${selectedColorPref === 'b' ? 'active' : ''}`}
                        onClick={() => setSelectedColorPref('b')}
                      >
                        <div className="color-circle black" />
                        <span>Black</span>
                      </button>
                      <button
                        type="button"
                        className={`color-pref-btn ${selectedColorPref === 'random' ? 'active' : ''}`}
                        onClick={() => setSelectedColorPref('random')}
                      >
                        <div className="color-circle random">🎲</div>
                        <span>Random (50/50)</span>
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="launch-room-btn"
                    onClick={handleCreateRoom}
                  >
                    Generate Room (3-Digit Code)
                  </button>
                </div>
              ) : (
                /* Tab 2: Join Room */
                <form onSubmit={handleJoinRoom} className="tab-pane join-room-pane">
                  <div className="lobby-section">
                    <label className="lobby-label" htmlFor="room-code-input">
                      <Shield size={15} />
                      <span>Enter 3-Digit Room Code</span>
                    </label>
                    <p className="join-subtext">
                      Enter the 3-digit number provided by the host (e.g. <code>482</code>):
                    </p>

                    <input
                      id="room-code-input"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={3}
                      placeholder="e.g. 523"
                      className="room-code-input"
                      value={joinCodeInput}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, '').slice(0, 3);
                        setJoinCodeInput(val);
                        setJoinError('');
                      }}
                      autoFocus
                    />
                  </div>

                  {joinError && (
                    <div className="join-error-msg">
                      <AlertCircle size={15} />
                      <span>{joinError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    className="launch-room-btn"
                    disabled={joinCodeInput.length !== 3}
                  >
                    Join Match
                  </button>
                </form>
              )}
            </div>
          )}
        </main>
      </div>
    );
  }

  // Active Match View (Single Board stage)
  const myColor = state.myColor || 'w';
  const opponentColor = myColor === 'w' ? 'b' : 'w';
  const isGameActive = !mp.gameOver.isOver;
  const hasStarted = mp.history.length > 0;

  return (
    <div className={`chess-app multiplayer-match-view ${isFocusMode ? 'focus-mode' : ''}`}>
      {/* Floating Toolbar when in Focus Mode */}
      {isFocusMode && (
        <div className="focus-floating-bar">
          <button
            type="button"
            className="focus-bar-btn"
            onClick={() => setShowLeaveConfirm(true)}
            title="Leave Match"
          >
            <Home size={16} />
            <span>Leave</span>
          </button>
          <button
            type="button"
            className="focus-bar-btn"
            onClick={mp.goToPrevMove}
            disabled={mp.currentPly === 0}
            title="Previous Move (Left Arrow)"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="focus-bar-btn"
            onClick={mp.goToNextMove}
            disabled={mp.currentPly >= mp.history.length}
            title="Next Move (Right Arrow)"
          >
            <ChevronRight size={16} />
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

      {/* Header */}
      <header className="app-header">
        <div className="logo-section">
          <button
            type="button"
            className="back-menu-btn"
            onClick={() => setShowLeaveConfirm(true)}
            title="Leave Match"
          >
            <Home size={16} />
            <span>Leave</span>
          </button>
          <div className="logo-icon">♟</div>
          <h1 className="app-title">Multiplayer Chess</h1>

          {/* Room Code Badge */}
          <div className="room-code-badge" onClick={handleCopyCode} title="Copy Room Code">
            <span>Room #{state.roomCode}</span>
            {copiedCode ? <Check size={13} /> : <Copy size={13} />}
          </div>
        </div>

        <div className="header-actions">
          {/* Your Assigned Color Badge */}
          <div className="player-role-badge">
            <span className={`role-dot ${myColor === 'w' ? 'white' : 'black'}`} />
            <span>You: {myColor === 'w' ? 'White' : 'Black'}</span>
          </div>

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

      {/* Main Game Workspace - Single Board Mode */}
      <main className="game-workspace">
        <div className="board-stage">
          {/* History Review Banner if reviewing past moves */}
          {mp.isViewingHistory && (
            <div className="history-review-banner">
              <span>Viewing move {mp.currentPly} of {mp.history.length}</span>
              <button
                type="button"
                className="history-return-btn"
                onClick={mp.goToLastMove}
              >
                Return to Live Board
              </button>
            </div>
          )}

          {/* Top Player Card (Opponent) */}
          <PlayerCard
            color={opponentColor}
            name={opponentColor === 'w' ? 'Opponent (White)' : 'Opponent (Black)'}
            isTurn={mp.activeColor === opponentColor && isGameActive}
            timeDisplay={mp.formatTime(opponentColor)}
            isLowTime={mp.isLowTime(opponentColor)}
            isUnlimited={state.timeControl.isUnlimited}
            captured={mp.capturedPieces.captured}
            advantage={mp.capturedPieces.advantage}
          />

          {/* Interactive Chessboard (Orientation fixed to player's color) */}
          <div className={`mp-board-wrapper ${!mp.isMyTurn ? 'opponent-turn' : ''}`}>
            <ChessBoard
              fen={mp.fen}
              orientation={myColor}
              selectedSquare={mp.selectedSquare}
              validMoves={mp.validMoves}
              lastMove={mp.lastMove}
              checkSquare={mp.checkSquare}
              onSquareClick={mp.handleSquareClick}
              onPieceDrop={mp.handlePieceDrop}
              premove={mp.premove}
              premoves={mp.premoves}
              premoveStartSquare={mp.premoveStart}
              onPremoveCancel={mp.cancelPremove}
            />
          </div>

          {/* Bottom Player Card (You) */}
          <PlayerCard
            color={myColor}
            name={myColor === 'w' ? 'You (White)' : 'You (Black)'}
            isTurn={mp.activeColor === myColor && isGameActive}
            timeDisplay={mp.formatTime(myColor)}
            isLowTime={mp.isLowTime(myColor)}
            isUnlimited={state.timeControl.isUnlimited}
            captured={mp.capturedPieces.captured}
            advantage={mp.capturedPieces.advantage}
          />
        </div>

        {/* Right Side Panel */}
        <aside className="side-panel">
          {/* Turn Alert Banner */}
          <div className={`turn-status-banner ${mp.isMyTurn ? 'my-turn-banner' : ''}`}>
            <div className="status-text">
              {mp.gameOver.isOver
                ? 'Game Finished'
                : mp.isMyTurn
                ? '🟢 Your Turn to Move'
                : `⏳ Waiting for Opponent (${mp.activeColor === 'w' ? 'White' : 'Black'})...`}
            </div>
            {mp.isCheck && !mp.gameOver.isOver && (
              <div className="status-badge-check">Check!</div>
            )}
          </div>

          {/* Algebraic Move History */}
          <MoveHistory
            history={mp.history}
            currentPly={mp.currentPly}
            onSelectMove={mp.goToMove}
            onFirstMove={mp.goToFirstMove}
            onPrevMove={mp.goToPrevMove}
            onNextMove={mp.goToNextMove}
            onLastMove={mp.goToLastMove}
          />

          {/* Game Actions */}
          <div className="game-actions-card">
            {mp.outgoingDrawOffer ? (
              <div className="draw-offered-status">
                <span>Draw offered. Waiting for opponent...</span>
              </div>
            ) : !showResignConfirm ? (
              <div className="secondary-actions-row">
                <button
                  type="button"
                  className="secondary-action-btn"
                  onClick={mp.offerDraw}
                  disabled={!isGameActive || !hasStarted}
                  title="Offer Draw to Opponent"
                >
                  <Handshake size={15} />
                  <span>Offer Draw</span>
                </button>

                <button
                  type="button"
                  className="secondary-action-btn danger"
                  onClick={() => setShowResignConfirm(true)}
                  disabled={!isGameActive || !hasStarted}
                  title="Resign Match"
                >
                  <Flag size={15} />
                  <span>Resign</span>
                </button>
              </div>
            ) : null}

            {/* Confirm Resign */}
            {showResignConfirm && (
              <div className="confirm-box">
                <div className="confirm-text">Are you sure you want to resign?</div>
                <div className="confirm-buttons">
                  <button
                    type="button"
                    className="confirm-btn yes"
                    onClick={() => {
                      mp.resign();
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
      {mp.pendingPromotion && (
        <PromotionModal
          color={mp.pendingPromotion.color}
          onSelect={mp.completePromotion}
          onCancel={mp.cancelPromotion}
        />
      )}

      {/* Incoming Draw Offer Modal */}
      {mp.incomingDrawOffer && (
        <div className="modal-backdrop">
          <div className="mp-dialog-card">
            <h3 className="mp-dialog-title">Draw Offer</h3>
            <p className="mp-dialog-text">Your opponent has offered a draw. Do you agree?</p>
            <div className="mp-dialog-actions">
              <button
                type="button"
                className="confirm-btn yes"
                onClick={() => mp.respondDraw(true)}
              >
                Accept Draw
              </button>
              <button
                type="button"
                className="confirm-btn no"
                onClick={() => mp.respondDraw(false)}
              >
                Decline
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Incoming Rematch Offer Modal (shown only if game over modal is not active) */}
      {!mp.gameOver.isOver && mp.incomingRematchOffer && (
        <div className="modal-backdrop">
          <div className="mp-dialog-card">
            <h3 className="mp-dialog-title">Rematch Request</h3>
            <p className="mp-dialog-text">Your opponent requested a rematch with swapped colors!</p>
            <div className="mp-dialog-actions">
              <button
                type="button"
                className="confirm-btn yes"
                onClick={() => mp.respondRematch(true)}
              >
                Accept Rematch
              </button>
              <button
                type="button"
                className="confirm-btn no"
                onClick={() => mp.respondRematch(false)}
              >
                Decline
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Leave Match Modal */}
      {showLeaveConfirm && (
        <div className="modal-backdrop" onClick={() => setShowLeaveConfirm(false)}>
          <div className="mp-dialog-card" onClick={(e) => e.stopPropagation()}>
            <h3 className="mp-dialog-title">Leave Match?</h3>
            <p className="mp-dialog-text">Are you sure you want to leave this game and return to the menu?</p>
            <div className="mp-dialog-actions">
              <button
                type="button"
                className="confirm-btn yes"
                onClick={() => {
                  mp.leaveRoom();
                  onBackToMenu();
                }}
              >
                Leave
              </button>
              <button
                type="button"
                className="confirm-btn no"
                onClick={() => setShowLeaveConfirm(false)}
              >
                Stay
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Modal */}
      {mp.gameOver.isOver && !isReviewing && (
        <GameOverModal
          gameOver={mp.gameOver}
          onRematch={mp.requestRematch}
          onChangeSettings={() => {
            mp.leaveRoom();
            onBackToMenu();
          }}
          rematchRequested={mp.outgoingRematchOffer}
          incomingRematch={mp.incomingRematchOffer}
          onAcceptRematch={() => mp.respondRematch(true)}
          onDeclineRematch={() => mp.respondRematch(false)}
          isMultiplayer={true}
          onReviewGame={() => setIsReviewing(true)}
        />
      )}
    </div>
  );
};
