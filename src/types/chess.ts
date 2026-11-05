export type PlayerColor = 'w' | 'b';

export type TimeControlCategory = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'custom' | 'unlimited';

export interface TimeControl {
  id: string;
  name: string;
  category: TimeControlCategory;
  initialSeconds: number; // 0 for unlimited
  incrementSeconds: number;
  isUnlimited: boolean;
}

export const TIME_CONTROL_PRESETS: TimeControl[] = [
  { id: 'unlimited', name: 'Unlimited (No Timer)', category: 'unlimited', initialSeconds: 0, incrementSeconds: 0, isUnlimited: true },
  { id: '1m', name: '1 min', category: 'bullet', initialSeconds: 60, incrementSeconds: 0, isUnlimited: false },
  { id: '1|1', name: '1 | 1', category: 'bullet', initialSeconds: 60, incrementSeconds: 1, isUnlimited: false },
  { id: '2|1', name: '2 | 1', category: 'bullet', initialSeconds: 120, incrementSeconds: 1, isUnlimited: false },
  { id: '3m', name: '3 min', category: 'blitz', initialSeconds: 180, incrementSeconds: 0, isUnlimited: false },
  { id: '3|2', name: '3 | 2', category: 'blitz', initialSeconds: 180, incrementSeconds: 2, isUnlimited: false },
  { id: '5m', name: '5 min', category: 'blitz', initialSeconds: 300, incrementSeconds: 0, isUnlimited: false },
  { id: '5|5', name: '5 | 5', category: 'blitz', initialSeconds: 300, incrementSeconds: 5, isUnlimited: false },
  { id: '10m', name: '10 min', category: 'rapid', initialSeconds: 600, incrementSeconds: 0, isUnlimited: false },
  { id: '15|10', name: '15 | 10', category: 'rapid', initialSeconds: 900, incrementSeconds: 10, isUnlimited: false },
  { id: '30m', name: '30 min', category: 'classical', initialSeconds: 1800, incrementSeconds: 0, isUnlimited: false },
];

export type GameOverReason =
  | 'checkmate'
  | 'stalemate'
  | 'threefold_repetition'
  | 'fifty_moves'
  | 'insufficient_material'
  | 'timeout'
  | 'resignation'
  | 'draw_agreed';

export interface GameOverState {
  isOver: boolean;
  winner: PlayerColor | 'draw' | null;
  reason: GameOverReason | null;
  message: string;
}

export interface CapturedPieces {
  w: { p: number; n: number; b: number; r: number; q: number };
  b: { p: number; n: number; b: number; r: number; q: number };
}
