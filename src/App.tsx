import { useState } from 'react';
import { MainMenu } from './components/MainMenu';
import { PassAndPlay } from './components/PassAndPlay';
import { MultiplayerGame } from './components/MultiplayerGame';
import './App.css';

export type AppMode = 'menu' | 'pass-and-play' | 'multiplayer';

export function App() {
  const [mode, setMode] = useState<AppMode>('menu');

  if (mode === 'pass-and-play') {
    return <PassAndPlay onBackToMenu={() => setMode('menu')} />;
  }

  if (mode === 'multiplayer') {
    return <MultiplayerGame onBackToMenu={() => setMode('menu')} />;
  }

  return <MainMenu onSelectMode={(selectedMode) => setMode(selectedMode)} />;
}

export default App;
