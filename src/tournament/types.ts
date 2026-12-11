import type { PlayerColor, GameOverReason } from '../types/chess';

export type TournamentStatus =
  | 'waiting_room'
  | 'ready_to_start'
  | 'in_progress'
  | 'round_completed'
  | 'final_in_progress'
  | 'completed'
  | 'cancelled';

export type TournamentPhase =
  | 'lobby'
  | 'swiss'
  | 'playoff'
  | 'final'
  | 'completed'
  | 'cancelled';

export type TournamentRoundType = 'swiss' | 'playoff' | 'final';

export type TournamentRoundStatus = 'pending' | 'in_progress' | 'completed';

export type TournamentMatchResult = 'white' | 'black' | 'draw';

export type TournamentResultReason =
  | GameOverReason
  | 'disconnect_forfeit';

export interface TournamentTimeControl {
  id: 'unlimited' | '3m' | '5m' | '5|3' | '10m';
  name: string;
  initialSeconds: number;
  incrementSeconds: number;
  isUnlimited: boolean;
  description: string;
}

export const TOURNAMENT_TIME_CONTROLS: TournamentTimeControl[] = [
  {
    id: 'unlimited',
    name: 'Unlimited (No Timer)',
    initialSeconds: 0,
    incrementSeconds: 0,
    isUnlimited: true,
    description: 'Play with no clock or time constraints',
  },
  {
    id: '3m',
    name: '3 min',
    initialSeconds: 180,
    incrementSeconds: 0,
    isUnlimited: false,
    description: 'Blitz • 3 minutes per player',
  },
  {
    id: '5m',
    name: '5 min',
    initialSeconds: 300,
    incrementSeconds: 0,
    isUnlimited: false,
    description: 'Blitz • 5 minutes per player',
  },
  {
    id: '5|3',
    name: '5 min + 3s',
    initialSeconds: 300,
    incrementSeconds: 3,
    isUnlimited: false,
    description: 'Blitz • 5 minutes + 3-second increment (Default)',
  },
  {
    id: '10m',
    name: '10 min',
    initialSeconds: 600,
    incrementSeconds: 0,
    isUnlimited: false,
    description: 'Rapid • 10 minutes per player',
  },
];

export const DEFAULT_TOURNAMENT_TIME_CONTROL = TOURNAMENT_TIME_CONTROLS[3]; // 5 min + 3s
export const TOURNAMENT_MIN_PARTICIPANTS = 4;
export const TOURNAMENT_MAX_PARTICIPANTS = 12;
export const TOURNAMENT_FORFEIT_GRACE_SECONDS = 60;

export type ConnectionHealth = 'connected' | 'reconnecting' | 'disconnected';

export interface TournamentRecord {
  id: string;
  roomCode: string;
  name: string;
  hostId: string;
  status: TournamentStatus;
  phase: TournamentPhase;
  participantLimit: number;
  timeControlId: TournamentTimeControl['id'];
  timeControl: number;
  increment: number;
  totalRounds: number;
  currentRound: number;
  forfeitGraceSeconds: number;
  championPlayerId: string | null;
  runnerUpPlayerId: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface TournamentPlayer {
  id: string;
  tournamentId: string;
  playerId: string;
  displayName: string;
  status: 'active' | 'left';
  joinedAt: string;
  lastSeenAt: string;
  ready: boolean;
  seedRank: number | null;
  byeCount: number;
  finalRank: number | null;
}

export interface TournamentRound {
  id: string;
  tournamentId: string;
  roundNumber: number;
  roundType: TournamentRoundType;
  status: TournamentRoundStatus;
  startedAt: string;
  completedAt: string | null;
}

export interface TournamentBye {
  id: string;
  tournamentId: string;
  roundId: string;
  playerId: string;
  pointsAwarded: number;
}

export interface TournamentMoveRecord {
  from: string;
  to: string;
  promotion?: string;
  san?: string;
}

export interface TournamentMatchGameState {
  fen: string;
  turn: PlayerColor;
  ply: number;
  moves: TournamentMoveRecord[];
  fenHistory: string[];
  drawOfferBy: PlayerColor | null;
  whiteTimeMs: number;
  blackTimeMs: number;
  lastMoveAt: string;
}

export interface TournamentMatch {
  id: string;
  tournamentId: string;
  roundId: string;
  boardNumber: number;
  matchType: TournamentRoundType;
  tiebreakAttempt: number;
  whitePlayerId: string;
  blackPlayerId: string;
  result: TournamentMatchResult | null;
  resultReason: TournamentResultReason | null;
  status: 'pending' | 'in_progress' | 'completed';
  gameState: TournamentMatchGameState;
  startedAt: string;
  completedAt: string | null;
}

export interface TournamentStanding {
  playerId: string;
  displayName: string;
  points: number;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  byes: number;
  buchholz: number;
  whiteGames: number;
  blackGames: number;
  colorBalance: number;
  rank: number;
  finalRank: number | null;
}

export interface TournamentSnapshot {
  serverNow: string;
  isParticipant: boolean;
  tournament: TournamentRecord;
  players: TournamentPlayer[];
  rounds: TournamentRound[];
  byes: TournamentBye[];
  matches: TournamentMatch[];
  standings: TournamentStanding[];
}

export interface TournamentIdentity {
  playerId: string;
  playerSecret: string;
  displayName: string;
}

export function getSwissRoundCount(participantCount: number): number {
  return participantCount >= 9 ? 4 : 3;
}

export function getConnectionHealth(
  lastSeenAt: string,
  serverNowMs: number,
  graceSeconds: number = TOURNAMENT_FORFEIT_GRACE_SECONDS
): { status: ConnectionHealth; offlineSeconds: number; graceRemainingSeconds: number } {
  const seenMs = Date.parse(lastSeenAt);
  const offlineSeconds = Number.isFinite(seenMs)
    ? Math.max(0, Math.floor((serverNowMs - seenMs) / 1000))
    : 0;
  const graceRemainingSeconds = Math.max(0, graceSeconds - offlineSeconds);

  if (offlineSeconds <= 25) {
    return { status: 'connected', offlineSeconds, graceRemainingSeconds };
  }
  if (offlineSeconds < graceSeconds) {
    return { status: 'reconnecting', offlineSeconds, graceRemainingSeconds };
  }
  return { status: 'disconnected', offlineSeconds, graceRemainingSeconds };
}

export function formatTournamentStatusLabel(status: TournamentStatus): string {
  switch (status) {
    case 'waiting_room':
      return 'Waiting Room';
    case 'ready_to_start':
      return 'Ready to Start';
    case 'in_progress':
      return 'In Progress';
    case 'round_completed':
      return 'Round Completed';
    case 'final_in_progress':
      return 'Final in Progress';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
  }
}
