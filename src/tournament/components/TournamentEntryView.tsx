import React, { useState } from 'react';
import { Trophy, Users, Clock, KeyRound, Sparkles, AlertCircle, Eye } from 'lucide-react';
import {
  DEFAULT_TOURNAMENT_TIME_CONTROL,
  TOURNAMENT_MAX_PARTICIPANTS,
  TOURNAMENT_MIN_PARTICIPANTS,
  TOURNAMENT_TIME_CONTROLS,
  getSwissRoundCount,
  type TournamentTimeControl,
} from '../types';

interface TournamentEntryViewProps {
  initialDisplayName: string;
  initialRoomCode?: string;
  busy: boolean;
  errorMessage: string | null;
  onClearError: () => void;
  onCreateTournament: (params: {
    name: string;
    displayName: string;
    participantLimit: number;
    timeControl: TournamentTimeControl;
  }) => Promise<unknown>;
  onJoinTournament: (params: {
    roomCode: string;
    displayName: string;
    asSpectator?: boolean;
  }) => Promise<unknown>;
}

export const TournamentEntryView: React.FC<TournamentEntryViewProps> = ({
  initialDisplayName,
  initialRoomCode = '',
  busy,
  errorMessage,
  onClearError,
  onCreateTournament,
  onJoinTournament,
}) => {
  const [activeTab, setActiveTab] = useState<'create' | 'join'>(
    initialRoomCode ? 'join' : 'create'
  );
  const [tournamentName, setTournamentName] = useState<string>('Swiss Arena Championship');
  const [displayName, setDisplayName] = useState<string>(initialDisplayName);
  const [participantLimit, setParticipantLimit] = useState<number>(8);
  const [selectedTc, setSelectedTc] = useState<TournamentTimeControl>(
    DEFAULT_TOURNAMENT_TIME_CONTROL
  );
  const [roomCodeInput, setRoomCodeInput] = useState<string>(initialRoomCode);
  const [offerSpectator, setOfferSpectator] = useState<boolean>(false);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tournamentName.trim() || !displayName.trim()) return;
    await onCreateTournament({
      name: tournamentName.trim(),
      displayName: displayName.trim(),
      participantLimit,
      timeControl: selectedTc,
    });
  };

  const handleJoinSubmit = async (e: React.FormEvent, asSpectator = false) => {
    e.preventDefault();
    if (!roomCodeInput.trim() || !displayName.trim()) return;
    setOfferSpectator(false);
    try {
      await onJoinTournament({
        roomCode: roomCodeInput.trim().toUpperCase(),
        displayName: displayName.trim(),
        asSpectator,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('TOURNAMENT_ALREADY_STARTED') || msg.includes('already started')) {
        setOfferSpectator(true);
      }
    }
  };

  return (
    <main className="trn-entry-main">
      <div className="trn-entry-card">
        <div className="trn-entry-hero">
          <div className="trn-entry-icon">
            <Trophy size={26} />
          </div>
          <div>
            <h1 className="trn-entry-title">Swiss Chess Tournament</h1>
            <p className="trn-entry-subtitle">
              4–12 players • Fair Swiss pairings • Top-2 Championship Final
            </p>
          </div>
        </div>

        <div className="trn-tabs-bar" role="tablist" aria-label="Tournament entry options">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'create'}
            className={`trn-tab-btn ${activeTab === 'create' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('create');
              setOfferSpectator(false);
              onClearError();
            }}
          >
            <Sparkles size={16} />
            <span>Host Tournament</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'join'}
            className={`trn-tab-btn ${activeTab === 'join' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('join');
              onClearError();
            }}
          >
            <KeyRound size={16} />
            <span>Join with Room Code</span>
          </button>
        </div>

        {errorMessage && (
          <div className="trn-error-banner" role="alert">
            <AlertCircle size={16} />
            <span>{errorMessage}</span>
          </div>
        )}

        {activeTab === 'create' ? (
          <form className="trn-form-pane" onSubmit={handleCreateSubmit}>
            <div className="trn-field">
              <label htmlFor="trn-host-name">Your Display Name</label>
              <input
                id="trn-host-name"
                type="text"
                maxLength={40}
                required
                placeholder="e.g. Magnus"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>

            <div className="trn-field">
              <label htmlFor="trn-name">Tournament Name</label>
              <input
                id="trn-name"
                type="text"
                maxLength={80}
                required
                placeholder="e.g. Friday Night Swiss"
                value={tournamentName}
                onChange={(e) => setTournamentName(e.target.value)}
              />
            </div>

            <div className="trn-field">
              <label htmlFor="trn-limit">
                <Users size={14} />
                <span>Maximum Players ({participantLimit} max)</span>
              </label>
              <div className="trn-limit-row">
                <input
                  id="trn-limit"
                  type="range"
                  min={TOURNAMENT_MIN_PARTICIPANTS}
                  max={TOURNAMENT_MAX_PARTICIPANTS}
                  value={participantLimit}
                  onChange={(e) => setParticipantLimit(Number(e.target.value))}
                />
                <span className="trn-limit-pill">{participantLimit} players</span>
              </div>
              <span className="trn-field-hint">
                4–8 players play 3 Swiss rounds • 9–12 players play 4 Swiss rounds (currently{' '}
                {getSwissRoundCount(participantLimit)} rounds at capacity) + Championship Final.
              </span>
            </div>

            <div className="trn-field">
              <span className="trn-label-text">
                <Clock size={14} />
                <span>Match Time Control (Swiss & Final)</span>
              </span>
              <div className="trn-tc-grid">
                {TOURNAMENT_TIME_CONTROLS.map((tc) => (
                  <button
                    key={tc.id}
                    type="button"
                    className={`trn-tc-option ${selectedTc.id === tc.id ? 'active' : ''}`}
                    onClick={() => setSelectedTc(tc)}
                  >
                    <span className="trn-tc-name">{tc.name}</span>
                    <span className="trn-tc-desc">{tc.description}</span>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="trn-primary-btn"
              disabled={busy || !displayName.trim() || !tournamentName.trim()}
            >
              {busy ? 'Creating Room...' : 'Create Tournament Lobby'}
            </button>
          </form>
        ) : (
          <form className="trn-form-pane" onSubmit={(e) => handleJoinSubmit(e, false)}>
            <div className="trn-field">
              <label htmlFor="trn-join-name">Your Display Name</label>
              <input
                id="trn-join-name"
                type="text"
                maxLength={40}
                required
                placeholder="Enter your name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>

            <div className="trn-field">
              <label htmlFor="trn-room-code">Tournament Room Code</label>
              <input
                id="trn-room-code"
                type="text"
                maxLength={8}
                required
                placeholder="e.g. K7M9P2"
                className="trn-code-input"
                value={roomCodeInput}
                onChange={(e) => {
                  setRoomCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                  setOfferSpectator(false);
                  onClearError();
                }}
              />
              <span className="trn-field-hint">
                Returning players automatically restore their seat and active match on rejoin.
              </span>
            </div>

            <button
              type="submit"
              className="trn-primary-btn"
              disabled={busy || !displayName.trim() || roomCodeInput.trim().length < 4}
            >
              {busy ? 'Joining...' : 'Join Tournament'}
            </button>

            {offerSpectator && (
              <button
                type="button"
                className="trn-secondary-btn trn-spectate-btn"
                disabled={busy || !displayName.trim() || roomCodeInput.trim().length < 4}
                onClick={(e) => handleJoinSubmit(e, true)}
              >
                <Eye size={16} />
                <span>Enter as Spectator (View Live Standings & Boards)</span>
              </button>
            )}
          </form>
        )}
      </div>
    </main>
  );
};
