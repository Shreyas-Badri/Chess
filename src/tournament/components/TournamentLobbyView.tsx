import React, { useState } from 'react';
import {
  Copy,
  Check,
  Crown,
  Users,
  Clock,
  Layers,
  Play,
  LogOut,
  XCircle,
  CheckCircle2,
  Circle,
  ShieldAlert,
} from 'lucide-react';
import {
  TOURNAMENT_MIN_PARTICIPANTS,
  formatTournamentStatusLabel,
  getConnectionHealth,
  getSwissRoundCount,
  type TournamentSnapshot,
} from '../types';

interface TournamentLobbyViewProps {
  snapshot: TournamentSnapshot;
  myPlayerId: string;
  busy: boolean;
  onToggleReady: (ready: boolean) => Promise<void>;
  onStartTournament: () => Promise<void>;
  onLeaveTournament: () => Promise<boolean>;
  onCancelTournament: () => Promise<void>;
  onBackToMenu: () => void;
}

export const TournamentLobbyView: React.FC<TournamentLobbyViewProps> = ({
  snapshot,
  myPlayerId,
  busy,
  onToggleReady,
  onStartTournament,
  onLeaveTournament,
  onCancelTournament,
  onBackToMenu,
}) => {
  const [copied, setCopied] = useState(false);
  const [showStartConfirm, setShowStartConfirm] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const { tournament, players } = snapshot;
  const activePlayers = players.filter((p) => p.status === 'active');
  const isHost = tournament.hostId === myPlayerId;
  const hostPlayer = activePlayers.find((p) => p.playerId === tournament.hostId);
  const me = activePlayers.find((p) => p.playerId === myPlayerId);
  const parsedServerNow = Date.parse(snapshot.serverNow);
  const serverNowMs = Number.isFinite(parsedServerNow) ? parsedServerNow : 0;

  const canStart =
    isHost &&
    activePlayers.length >= TOURNAMENT_MIN_PARTICIPANTS &&
    activePlayers.length <= tournament.participantLimit &&
    tournament.phase === 'lobby';

  const readyCount = activePlayers.filter((p) => p.ready).length;
  const plannedRounds = getSwissRoundCount(Math.max(4, activePlayers.length));

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(tournament.roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard denied
    }
  };

  if (tournament.status === 'cancelled') {
    return (
      <main className="trn-lobby-main">
        <div className="trn-cancelled-card">
          <XCircle size={40} className="trn-danger-icon" />
          <h1>Tournament Cancelled</h1>
          <p>The host closed this tournament room before play began.</p>
          <button type="button" className="trn-primary-btn" onClick={onBackToMenu}>
            Return to Main Menu
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="trn-lobby-main">
      <div className="trn-lobby-grid">
        {/* Left: Tournament Information & Host Controls */}
        <section className="trn-panel-card">
          <div className="trn-lobby-title-row">
            <div>
              <span className={`trn-status-badge status-${tournament.status}`}>
                {formatTournamentStatusLabel(tournament.status)}
              </span>
              <h1 className="trn-lobby-name">{tournament.name}</h1>
            </div>
          </div>

          <div
            className="trn-room-code-box"
            onClick={handleCopyCode}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') handleCopyCode();
            }}
            aria-label={`Copy room code ${tournament.roomCode}`}
          >
            <div>
              <span className="trn-code-label">ROOM CODE</span>
              <span className="trn-code-value">{tournament.roomCode}</span>
            </div>
            <span className="trn-copy-pill">
              {copied ? <Check size={16} /> : <Copy size={16} />}
              <span>{copied ? 'Copied!' : 'Copy Code'}</span>
            </span>
          </div>

          <dl className="trn-info-grid">
            <div className="trn-info-item">
              <dt>Host</dt>
              <dd>{hostPlayer?.displayName ?? 'Host'}</dd>
            </div>
            <div className="trn-info-item">
              <dt>Participants</dt>
              <dd>
                <Users size={14} /> {activePlayers.length} / {tournament.participantLimit}
              </dd>
            </div>
            <div className="trn-info-item">
              <dt>Format</dt>
              <dd>Swiss + Championship Final</dd>
            </div>
            <div className="trn-info-item">
              <dt>Swiss Rounds</dt>
              <dd>
                <Layers size={14} /> {plannedRounds} rounds
              </dd>
            </div>
            <div className="trn-info-item">
              <dt>Time Control</dt>
              <dd>
                <Clock size={14} />{' '}
                {tournament.timeControl === 0 || tournament.timeControlId === 'unlimited'
                  ? 'Unlimited (No Timer)'
                  : `${Math.floor(tournament.timeControl / 60)} min${
                      tournament.increment > 0 ? ` + ${tournament.increment}s` : ''
                    }`}
              </dd>
            </div>
            <div className="trn-info-item">
              <dt>Forfeit Policy</dt>
              <dd>{tournament.forfeitGraceSeconds}s grace period</dd>
            </div>
          </dl>

          <div className="trn-lobby-actions">
            {isHost ? (
              <>
                <button
                  type="button"
                  className="trn-primary-btn"
                  disabled={!canStart || busy}
                  onClick={() => setShowStartConfirm(true)}
                >
                  <Play size={16} />
                  <span>
                    {activePlayers.length < TOURNAMENT_MIN_PARTICIPANTS
                      ? `Need ${TOURNAMENT_MIN_PARTICIPANTS - activePlayers.length} More Player(s)`
                      : 'Start Tournament'}
                  </span>
                </button>
                <div className="trn-secondary-actions-row">
                  <button
                    type="button"
                    className="trn-secondary-btn"
                    onClick={handleCopyCode}
                  >
                    {copied ? <Check size={15} /> : <Copy size={15} />}
                    <span>{copied ? 'Copied Code' : 'Copy Room Code'}</span>
                  </button>
                  <button
                    type="button"
                    className="trn-secondary-btn danger"
                    disabled={busy}
                    onClick={() => setShowCancelConfirm(true)}
                  >
                    <XCircle size={15} />
                    <span>Cancel Tournament</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="trn-secondary-actions-row">
                {me && (
                  <button
                    type="button"
                    className={`trn-primary-btn ${me.ready ? 'trn-ready-active' : ''}`}
                    disabled={busy}
                    onClick={() => onToggleReady(!me.ready)}
                  >
                    {me.ready ? <CheckCircle2 size={16} /> : <Circle size={16} />}
                    <span>{me.ready ? 'Ready (Click to Unready)' : 'Mark Ready'}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="trn-secondary-btn danger"
                  disabled={busy}
                  onClick={async () => {
                    const left = await onLeaveTournament();
                    if (left) onBackToMenu();
                  }}
                >
                  <LogOut size={15} />
                  <span>Leave Tournament</span>
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Right: Participant Roster */}
        <section className="trn-panel-card">
          <div className="trn-roster-header">
            <h2>Participants ({activePlayers.length}/{tournament.participantLimit})</h2>
            <span className="trn-ready-summary">
              {readyCount} / {activePlayers.length} ready
            </span>
          </div>

          <ul className="trn-player-list">
            {activePlayers.map((p) => {
              const health = getConnectionHealth(
                p.lastSeenAt,
                serverNowMs,
                tournament.forfeitGraceSeconds
              );
              const isPlayerHost = p.playerId === tournament.hostId;
              const isMe = p.playerId === myPlayerId;

              return (
                <li key={p.playerId} className={`trn-player-row ${isMe ? 'is-me' : ''}`}>
                  <div className="trn-player-identity">
                    <span
                      className={`trn-conn-dot ${health.status}`}
                      title={`Connection: ${health.status}`}
                      aria-label={`Connection status: ${health.status}`}
                    />
                    <span className="trn-player-display">{p.displayName}</span>
                    {isMe && <span className="trn-tag you">You</span>}
                    {isPlayerHost && (
                      <span className="trn-tag host">
                        <Crown size={12} /> Host
                      </span>
                    )}
                  </div>
                  <div className="trn-player-meta">
                    <span className={`trn-ready-pill ${p.ready ? 'ready' : 'waiting'}`}>
                      {p.ready ? 'Ready' : 'Not Ready'}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="trn-lobby-rule-note">
            <ShieldAlert size={15} />
            <span>
              Minimum 4 players required to start. Once started, the roster and settings lock
              automatically.
            </span>
          </div>
        </section>
      </div>

      {/* Host Start Confirmation Modal */}
      {showStartConfirm && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="trn-start-confirm-title"
          onClick={() => setShowStartConfirm(false)}
        >
          <div className="trn-modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 id="trn-start-confirm-title">Start Tournament Now?</h2>
            <p>
              Starting with <strong>{activePlayers.length} participants</strong> for{' '}
              <strong>{plannedRounds} Swiss rounds</strong> followed by the Championship Final.
              {readyCount < activePlayers.length &&
                ` (${activePlayers.length - readyCount} participant(s) have not toggled Ready yet.)`}
            </p>
            <p className="trn-modal-warning">
              Once started, no new participants can join and players cannot be removed.
            </p>
            <div className="trn-modal-actions">
              <button
                type="button"
                className="trn-secondary-btn"
                onClick={() => setShowStartConfirm(false)}
              >
                Go Back
              </button>
              <button
                type="button"
                className="trn-primary-btn"
                disabled={busy}
                onClick={async () => {
                  setShowStartConfirm(false);
                  await onStartTournament();
                }}
              >
                Confirm & Generate Round 1
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Host Cancel Confirmation Modal */}
      {showCancelConfirm && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="trn-cancel-confirm-title"
          onClick={() => setShowCancelConfirm(false)}
        >
          <div className="trn-modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 id="trn-cancel-confirm-title">Cancel Tournament?</h2>
            <p>This will permanently close lobby #{tournament.roomCode} for all joined players.</p>
            <div className="trn-modal-actions">
              <button
                type="button"
                className="trn-secondary-btn"
                onClick={() => setShowCancelConfirm(false)}
              >
                Keep Lobby Open
              </button>
              <button
                type="button"
                className="trn-danger-btn"
                disabled={busy}
                onClick={async () => {
                  setShowCancelConfirm(false);
                  await onCancelTournament();
                }}
              >
                Cancel Tournament
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
