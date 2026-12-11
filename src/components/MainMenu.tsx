import React, { useState } from 'react';
import { Users, Globe, Trophy, Settings, ShieldCheck, Sparkles, Monitor, RotateCcw, Award } from 'lucide-react';
import './MainMenu.css';
import { getSupabaseConfig, saveSupabaseConfig, isSupabaseConfigured } from '../utils/supabase';

interface MainMenuProps {
  onSelectMode: (mode: 'pass-and-play' | 'multiplayer' | 'tournament') => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({ onSelectMode }) => {
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [config, setConfig] = useState(getSupabaseConfig());
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    saveSupabaseConfig(config.url, config.anonKey);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2500);
  };

  const configured = isSupabaseConfigured();

  return (
    <div className="main-menu-container">
      {/* Background Decorative Chess Grid */}
      <div className="menu-backdrop-glow" />

      {/* Top Navbar */}
      <header className="menu-header">
        <div className="menu-brand">
          <div className="menu-logo-badge">♟</div>
          <span className="menu-brand-name">Chess Arena</span>
        </div>

        <button
          type="button"
          className="menu-settings-btn"
          onClick={() => setShowSettings(true)}
          title="Supabase Settings"
        >
          <Settings size={17} />
          <span>Supabase Config</span>
          {configured ? (
            <span className="status-dot connected" title="Configured" />
          ) : (
            <span className="status-dot unconfigured" title="Needs keys / using local peer" />
          )}
        </button>
      </header>

      {/* Hero Section */}
      <div className="menu-hero">
        <div className="hero-pill">
          <Sparkles size={14} />
          <span>Modern Web Chess Platform</span>
        </div>
        <h1 className="hero-title">Choose Your Game Mode</h1>
        <p className="hero-subtitle">
          Play face-to-face with dual boards and automatic rotation, or battle across devices in real-time online multiplayer.
        </p>
      </div>

      {/* Modes Grid */}
      <div className="mode-cards-grid">
        {/* Card 1: Pass & Play */}
        <div
          className="mode-card pass-play-card"
          onClick={() => onSelectMode('pass-and-play')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') onSelectMode('pass-and-play');
          }}
        >
          <div className="mode-card-header">
            <div className="mode-icon-wrapper pass-play-icon">
              <Users size={30} />
            </div>
            <div className="mode-badge local-badge">Pass & Play</div>
          </div>

          <h2 className="mode-name">Pass n Play</h2>
          <p className="mode-desc">
            Play locally on the same device with customized perspectives, timers, and focus mode.
          </p>

          <ul className="mode-feature-list">
            <li>
              <Monitor size={15} />
              <span>Dual side-by-side boards</span>
            </li>
            <li>
              <RotateCcw size={15} />
              <span>Turn board after each turn</span>
            </li>
            <li>
              <ShieldCheck size={15} />
              <span>Strict FIDE rules & clocks</span>
            </li>
          </ul>

          <button
            type="button"
            className="mode-launch-btn pass-play-btn"
            onClick={(e) => {
              e.stopPropagation();
              onSelectMode('pass-and-play');
            }}
          >
            Play Pass & Play
          </button>
        </div>

        {/* Card 2: Multiplayer */}
        <div
          className="mode-card multiplayer-card"
          onClick={() => onSelectMode('multiplayer')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') onSelectMode('multiplayer');
          }}
        >
          <div className="mode-card-header">
            <div className="mode-icon-wrapper multiplayer-icon">
              <Globe size={30} />
            </div>
            <div className="mode-badge online-badge">Multiplayer</div>
          </div>

          <h2 className="mode-name">Multiplayer</h2>
          <p className="mode-desc">
            Host or join games with simple 3-digit room codes. Choose your color or randomize.
          </p>

          <ul className="mode-feature-list">
            <li>
              <Globe size={15} />
              <span>Supabase real-time sync</span>
            </li>
            <li>
              <Sparkles size={15} />
              <span>3-digit easy room code</span>
            </li>
            <li>
              <ShieldCheck size={15} />
              <span>Color choice (White, Black, Random)</span>
            </li>
          </ul>

          <button
            type="button"
            className="mode-launch-btn multiplayer-btn"
            onClick={(e) => {
              e.stopPropagation();
              onSelectMode('multiplayer');
            }}
          >
            Play Multiplayer
          </button>
        </div>

        {/* Card 3: Tournament */}
        <div
          className="mode-card tournament-card"
          onClick={() => onSelectMode('tournament')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') onSelectMode('tournament');
          }}
        >
          <div className="mode-card-header">
            <div className="mode-icon-wrapper tournament-icon">
              <Trophy size={30} />
            </div>
            <div className="mode-badge tournament-badge">Tournament</div>
          </div>

          <h2 className="mode-name">Tournament</h2>
          <p className="mode-desc">
            Host or join private 4–12 player Swiss tournaments with live standings and a championship final.
          </p>

          <ul className="mode-feature-list">
            <li>
              <Users size={15} />
              <span>4–12 players via room code</span>
            </li>
            <li>
              <Award size={15} />
              <span>Swiss rounds & Buchholz tiebreakers</span>
            </li>
            <li>
              <Trophy size={15} />
              <span>Top-2 Championship Final & Game Review</span>
            </li>
          </ul>

          <button
            type="button"
            className="mode-launch-btn tournament-btn"
            onClick={(e) => {
              e.stopPropagation();
              onSelectMode('tournament');
            }}
          >
            Enter Tournament
          </button>
        </div>
      </div>

      {/* Supabase Settings Modal */}
      {showSettings && (
        <div className="modal-backdrop" onClick={() => setShowSettings(false)}>
          <div className="settings-modal" onClick={(e) => e.stopPropagation()}>
            <div className="settings-modal-header">
              <div className="settings-modal-title">
                <Settings size={20} />
                <span>Supabase Configuration</span>
              </div>
              <button
                type="button"
                className="close-settings-btn"
                onClick={() => setShowSettings(false)}
              >
                ✕
              </button>
            </div>

            <p className="settings-modal-desc">
              Connect your Supabase project for real-time online multiplayer across different machines.
            </p>

            <form onSubmit={handleSaveConfig} className="settings-form">
              <div className="form-group">
                <label htmlFor="sb-url">Supabase Project URL</label>
                <input
                  id="sb-url"
                  type="text"
                  placeholder="https://xyzcompany.supabase.co"
                  value={config.url}
                  onChange={(e) => setConfig({ ...config, url: e.target.value.trim() })}
                />
              </div>

              <div className="form-group">
                <label htmlFor="sb-key">Supabase Anon / Public Key</label>
                <input
                  id="sb-key"
                  type="text"
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI..."
                  value={config.anonKey}
                  onChange={(e) => setConfig({ ...config, anonKey: e.target.value.trim() })}
                />
              </div>

              <div className="settings-info-box">
                <strong>Where to find these:</strong>
                <ol>
                  <li>Log in to <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">supabase.com/dashboard</a></li>
                  <li>Select your project &rarr; <strong>Project Settings</strong> (gear icon) &rarr; <strong>API</strong></li>
                  <li>Copy <strong>Project URL</strong> and <strong>Project API Keys (anon / public)</strong></li>
                </ol>
                <p className="fallback-note">
                  💡 <em>Note: If credentials are not entered yet, multiplayer automatically uses local browser peer channels so you can test across two tabs instantly!</em>
                </p>
              </div>

              {saveSuccess && (
                <div className="save-success-msg">✓ Supabase credentials saved successfully!</div>
              )}

              <div className="settings-actions">
                <button type="submit" className="save-settings-btn">
                  Save Credentials
                </button>
                <button
                  type="button"
                  className="cancel-settings-btn"
                  onClick={() => setShowSettings(false)}
                >
                  Close
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
