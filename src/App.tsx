import { useState } from 'react';
import { MainMenu } from './components/MainMenu';
import { PassAndPlay } from './components/PassAndPlay';
import { MultiplayerGame } from './components/MultiplayerGame';
import { TournamentApp } from './tournament/components/TournamentApp';
import './App.css';

export type AppMode = 'menu' | 'pass-and-play' | 'multiplayer' | 'tournament';

function getInitialAppMode(): AppMode {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('tournament')) {
      return 'tournament';
    }
  }
  return 'menu';
}

export function App() {
  const [mode, setMode] = useState<AppMode>(getInitialAppMode);

  if (mode === 'pass-and-play') {
    return <PassAndPlay onBackToMenu={() => setMode('menu')} />;
  }

  if (mode === 'multiplayer') {
    return <MultiplayerGame onBackToMenu={() => setMode('menu')} />;
  }

  if (mode === 'tournament') {
    return <TournamentApp onBackToMenu={() => setMode('menu')} />;
  }

  return <MainMenu onSelectMode={(selectedMode) => setMode(selectedMode)} />;
}

export default App;
