import React, { useState } from 'react';
import {
  Home,
  Trophy,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  AlertCircle,
  Copy,
  Check,
  RefreshCw,
} from 'lucide-react';
import { GameReviewView } from '../../components/GameReview/GameReviewView';
import { soundFX } from '../../utils/audio';
import { useTournament } from '../hooks/useTournament';
import type { TournamentMatch } from '../types';
import { TournamentEntryView } from './TournamentEntryView';
import { TournamentLobbyView } from './TournamentLobbyView';
import { TournamentRoomView } from './TournamentRoomView';
import './Tournament.css';

interface TournamentAppProps {
  onBackToMenu: () => void;
}

export const TournamentApp: React.FC<TournamentAppProps> = ({ onBackToMenu }) => {
  const trn = useTournament();
  const [soundEnabled, setSoundEnabled] = useState<boolean>(soundFX.isEnabled());
  const [reviewingMatch, setReviewingMatch] = useState<TournamentMatch | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    soundFX.setEnabled(next);
  };

  const handleBackToMainMenu = () => {
    trn.exitToTournamentHome();
    onBackToMenu();
  };

  const handleCopyCode = async () => {
    if (!trn.snapshot?.tournament.roomCode) return;
    try {
      await navigator.clipboard.writeText(trn.snapshot.tournament.roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore
    }
  };

  // Game Review integration for any completed tournament match
  if (reviewingMatch && trn.snapshot) {
    const playerMap = new Map(trn.snapshot.players.map((p) => [p.playerId, p]));
    const whiteName = playerMap.get(reviewingMatch.whitePlayerId)?.displayName ?? 'White';
    const blackName = playerMap.get(reviewingMatch.blackPlayerId)?.displayName ?? 'Black';
    const resultTitle =
      reviewingMatch.result === 'draw'
        ? `Draw (${reviewingMatch.resultReason?.replace(/_/g, ' ') || 'Agreed'})`
        : `${reviewingMatch.result === 'white' ? whiteName : blackName} Won`;
    const viewerColor =
      reviewingMatch.blackPlayerId === trn.identity.playerId ? 'b' : 'w';

    return (
      <GameReviewView
        moves={reviewingMatch.gameState.moves.map((m) => ({
          from: m.from,
          to: m.to,
          promotion: m.promotion,
        }))}
        initialFen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
        whitePlayerName={whiteName}
        blackPlayerName={blackName}
        resultTitle={resultTitle}
        playerColor={viewerColor}
        onBack={() => setReviewingMatch(null)}
      />
    );
  }

  const snap = trn.snapshot;
  const needsLobbyJoinPrompt =
    snap !== null &&
    snap.tournament.phase === 'lobby' &&
    !snap.isParticipant &&
    snap.tournament.status !== 'cancelled';

  const backendLabel =
    trn.backendMode === 'supabase'
      ? 'Supabase Authoritative Sync'
      : trn.backendMode === 'local_fallback_unmigrated'
      ? 'Local Multi-Tab Mode (Apply SQL migration for cross-device play)'
      : 'Local Multi-Tab Mode (Configure Supabase for cross-device play)';

  return (
    <div className="trn-shell">
      <header className="app-header trn-header">
        <div className="logo-section">
          <button
            type="button"
            className="back-menu-btn"
            onClick={handleBackToMainMenu}
            title="Return to Main Menu"
          >
            <Home size={16} />
            <span>Menu</span>
          </button>
          <div className="logo-icon trn-logo-icon">
            <Trophy size={16} />
          </div>
          <span className="app-title">Chess Tournament</span>
          {snap && (
            <button
              type="button"
              className="room-code-badge"
              onClick={handleCopyCode}
              title="Copy tournament room code"
            >
              <span>Code: {snap.tournament.roomCode}</span>
              {copiedCode ? <Check size={13} /> : <Copy size={13} />}
            </button>
          )}
        </div>

        <div className="header-actions">
          <span
            className={`trn-backend-pill ${
              trn.backendMode === 'supabase' ? 'online' : 'local'
            }`}
            title={backendLabel}
          >
            {trn.backendMode === 'supabase' ? 'Supabase Sync' : 'Local Tab Sync'}
          </span>

          {snap && (
            <span
              className={`trn-rt-pill ${trn.realtimeStatus}`}
              title={`Realtime connection: ${trn.realtimeStatus}`}
            >
              {trn.realtimeStatus === 'connected' ? (
                <Wifi size={14} />
              ) : (
                <WifiOff size={14} />
              )}
              <span>
                {trn.realtimeStatus === 'connected'
                  ? 'Live'
                  : trn.realtimeStatus === 'reconnecting'
                  ? 'Reconnecting'
                  : 'Offline'}
              </span>
            </span>
          )}

          {snap && (
            <button
              type="button"
              className="header-btn"
              onClick={() => trn.refreshState(snap.tournament.roomCode, false)}
              title="Refresh Tournament State"
            >
              <RefreshCw size={15} />
            </button>
          )}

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

      {trn.backendMode !== 'supabase' && (
        <div className="trn-mode-notice" role="status">
          <span>
            {trn.backendMode === 'local_fallback_unmigrated'
              ? 'Running in Local Multi-Tab Mode because the Supabase tournament SQL migration has not been applied to this project yet. Cross-tab testing works locally; apply supabase/migrations/20261210_tournament_mode.sql in Supabase for cross-device online tournaments.'
              : 'Running in Local Multi-Tab Mode (Supabase not configured). Open multiple browser tabs to test a 4–12 player tournament immediately.'}
          </span>
        </div>
      )}

      {trn.realtimeStatus !== 'connected' && snap && (
        <div className="trn-warning-banner" role="status">
          <WifiOff size={15} />
          <span>
            Realtime connection interrupted ({trn.realtimeStatus}). Background sync remains active
            and your tournament progress is preserved.
          </span>
        </div>
      )}

      {trn.errorMessage && snap && (
        <div className="trn-global-error" role="alert">
          <AlertCircle size={15} />
          <span>{trn.errorMessage}</span>
          <button
            type="button"
            className="trn-dismiss-btn"
            onClick={trn.clearError}
            aria-label="Dismiss error"
          >
            ✕
          </button>
        </div>
      )}

      {trn.loading && !snap ? (
        <main className="trn-loading-state">
          <div className="waiting-spinner-ring" />
          <p>Restoring tournament session...</p>
        </main>
      ) : !snap || needsLobbyJoinPrompt ? (
        <TournamentEntryView
          initialDisplayName={trn.identity.displayName}
          initialRoomCode={snap?.tournament.roomCode ?? trn.roomCode ?? ''}
          busy={trn.actionBusy}
          errorMessage={trn.errorMessage}
          onClearError={trn.clearError}
          onCreateTournament={trn.createTournament}
          onJoinTournament={trn.joinTournament}
        />
      ) : snap.tournament.phase === 'lobby' || snap.tournament.status === 'cancelled' ? (
        <TournamentLobbyView
          snapshot={snap}
          myPlayerId={trn.identity.playerId}
          busy={trn.actionBusy}
          onToggleReady={trn.toggleReady}
          onStartTournament={trn.startTournament}
          onLeaveTournament={trn.leaveTournament}
          onCancelTournament={trn.cancelTournament}
          onBackToMenu={handleBackToMainMenu}
        />
      ) : (
        <TournamentRoomView
          snapshot={snap}
          myPlayerId={trn.identity.playerId}
          serverClockOffsetMs={trn.serverClockOffsetMs}
          busy={trn.actionBusy}
          onSubmitMove={trn.submitMove}
          onResign={trn.resignMatch}
          onOfferDraw={trn.offerDraw}
          onRespondDraw={trn.respondDraw}
          onClaimTimeout={trn.claimTimeout}
          onClaimDisconnectForfeit={trn.claimDisconnectForfeit}
          onReviewMatch={(m) => setReviewingMatch(m)}
        />
      )}
    </div>
  );
};
