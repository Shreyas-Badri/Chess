import React from 'react';
import { Users, Globe, Trophy, ShieldCheck, Sparkles, Monitor, RotateCcw, Award } from 'lucide-react';
import './MainMenu.css';

interface MainMenuProps {
  onSelectMode: (mode: 'pass-and-play' | 'multiplayer' | 'tournament') => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({ onSelectMode }) => {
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
    </div>
  );
};
