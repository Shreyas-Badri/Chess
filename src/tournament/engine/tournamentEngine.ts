import { Chess, type Square } from 'chess.js';
import type {
  TournamentMatch,
  TournamentMatchGameState,
  TournamentMatchResult,
  TournamentPlayer,
  TournamentResultReason,
  TournamentRound,
  TournamentSnapshot,
  TournamentTimeControl,
} from '../types';
import {
  TOURNAMENT_FORFEIT_GRACE_SECONDS,
  TOURNAMENT_MAX_PARTICIPANTS,
  TOURNAMENT_MIN_PARTICIPANTS,
  getSwissRoundCount,
} from '../types.ts';
import { generateSwissRoundPairings } from './pairing.ts';
import { computeSwissStandings, determineFinalistQualification } from './standings.ts';

const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function createInitialGameState(
  initialSeconds: number,
  nowIso: string = new Date().toISOString()
): TournamentMatchGameState {
  return {
    fen: INITIAL_FEN,
    turn: 'w',
    ply: 0,
    moves: [],
    fenHistory: [INITIAL_FEN],
    drawOfferBy: null,
    whiteTimeMs: initialSeconds * 1000,
    blackTimeMs: initialSeconds * 1000,
    lastMoveAt: nowIso,
  };
}

/**
 * Evaluates live authoritative clock remaining ms from server-synced timestamp.
 */
export function computeLiveClockMs(
  gameState: TournamentMatchGameState,
  status: TournamentMatch['status'],
  serverNowMs: number,
  isUnlimited = false
): { whiteMs: number; blackMs: number } {
  if (isUnlimited) {
    return { whiteMs: 0, blackMs: 0 };
  }
  if (status !== 'in_progress') {
    return { whiteMs: gameState.whiteTimeMs, blackMs: gameState.blackTimeMs };
  }

  const lastMoveMs = Date.parse(gameState.lastMoveAt);
  const elapsedMs = Number.isFinite(lastMoveMs) ? Math.max(0, serverNowMs - lastMoveMs) : 0;

  if (gameState.turn === 'w') {
    return {
      whiteMs: Math.max(0, gameState.whiteTimeMs - elapsedMs),
      blackMs: gameState.blackTimeMs,
    };
  }
  return {
    whiteMs: gameState.whiteTimeMs,
    blackMs: Math.max(0, gameState.blackTimeMs - elapsedMs),
  };
}

/**
 * Uses the existing chess.js engine to validate a move and evaluate FIDE game-over states.
 */
export function evaluateChessMove(
  currentFen: string,
  moveInput: { from: Square; to: Square; promotion?: string }
): {
  valid: boolean;
  nextFen: string;
  san: string;
  promotion?: string;
  claimResult: TournamentMatchResult | null;
  claimReason: TournamentResultReason | null;
} {
  const chess = new Chess(currentFen);
  try {
    const res = chess.move(moveInput);
    if (!res) {
      return {
        valid: false,
        nextFen: currentFen,
        san: '',
        claimResult: null,
        claimReason: null,
      };
    }

    let claimResult: TournamentMatchResult | null = null;
    let claimReason: TournamentResultReason | null = null;

    if (chess.isCheckmate()) {
      claimResult = chess.turn() === 'w' ? 'black' : 'white';
      claimReason = 'checkmate';
    } else if (chess.isStalemate()) {
      claimResult = 'draw';
      claimReason = 'stalemate';
    } else if (chess.isThreefoldRepetition()) {
      claimResult = 'draw';
      claimReason = 'threefold_repetition';
    } else if (chess.isInsufficientMaterial()) {
      claimResult = 'draw';
      claimReason = 'insufficient_material';
    } else if (chess.isDraw()) {
      claimResult = 'draw';
      claimReason = 'fifty_moves';
    }

    return {
      valid: true,
      nextFen: chess.fen(),
      san: res.san,
      promotion: res.promotion,
      claimResult,
      claimReason,
    };
  } catch {
    return {
      valid: false,
      nextFen: currentFen,
      san: '',
      claimResult: null,
      claimReason: null,
    };
  }
}

export function generateRoomCode(existingCodes: Set<string>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!existingCodes.has(code)) return code;
  }
  throw new Error('Could not generate unique room code');
}

export function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function createSecretToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${createUuid()}-${createUuid()}`;
}

/**
 * Pure authoritative state machine engine used both by tests and the local multi-tab coordinator.
 * Mirrors the exact invariants enforced by the PostgreSQL SECURITY DEFINER RPCs.
 */
export class LocalTournamentEngine {
  public static createTournament(params: {
    name: string;
    hostId: string;
    hostName: string;
    participantLimit: number;
    timeControl: TournamentTimeControl;
    existingRoomCodes?: Set<string>;
    nowIso?: string;
  }): TournamentSnapshot {
    const nowIso = params.nowIso ?? new Date().toISOString();
    const limit = Math.max(
      TOURNAMENT_MIN_PARTICIPANTS,
      Math.min(TOURNAMENT_MAX_PARTICIPANTS, params.participantLimit)
    );
    const id = createUuid();
    const roomCode = generateRoomCode(params.existingRoomCodes ?? new Set());

    const hostPlayer: TournamentPlayer = {
      id: createUuid(),
      tournamentId: id,
      playerId: params.hostId,
      displayName: params.hostName.trim(),
      status: 'active',
      joinedAt: nowIso,
      lastSeenAt: nowIso,
      ready: true,
      seedRank: null,
      byeCount: 0,
      finalRank: null,
    };

    const snapshot: TournamentSnapshot = {
      serverNow: nowIso,
      isParticipant: true,
      tournament: {
        id,
        roomCode,
        name: params.name.trim(),
        hostId: params.hostId,
        status: 'waiting_room',
        phase: 'lobby',
        participantLimit: limit,
        timeControlId: params.timeControl.id,
        timeControl: params.timeControl.initialSeconds,
        increment: params.timeControl.incrementSeconds,
        totalRounds: 3,
        currentRound: 0,
        forfeitGraceSeconds: TOURNAMENT_FORFEIT_GRACE_SECONDS,
        championPlayerId: null,
        runnerUpPlayerId: null,
        createdAt: nowIso,
        startedAt: null,
        completedAt: null,
      },
      players: [hostPlayer],
      rounds: [],
      byes: [],
      matches: [],
      standings: [],
    };

    snapshot.standings = computeSwissStandings(snapshot.players, snapshot.matches, snapshot.byes);
    return snapshot;
  }

  public static joinTournament(
    snapshot: TournamentSnapshot,
    params: {
      playerId: string;
      displayName: string;
      asSpectator?: boolean;
      nowIso?: string;
    }
  ): { snapshot: TournamentSnapshot; role: 'participant' | 'spectator'; rejoined: boolean } {
    const nowIso = params.nowIso ?? new Date().toISOString();
    const next = structuredClone(snapshot);
    next.serverNow = nowIso;

    if (next.tournament.status === 'cancelled') {
      throw new Error('TOURNAMENT_CANCELLED');
    }

    const existing = next.players.find((p) => p.playerId === params.playerId);
    if (existing && existing.status === 'active') {
      existing.lastSeenAt = nowIso;
      next.isParticipant = true;
      return { snapshot: next, role: 'participant', rejoined: true };
    }

    if (next.tournament.phase !== 'lobby') {
      if (params.asSpectator) {
        next.isParticipant = false;
        return { snapshot: next, role: 'spectator', rejoined: false };
      }
      throw new Error('TOURNAMENT_ALREADY_STARTED');
    }

    const activePlayers = next.players.filter((p) => p.status === 'active');
    if (activePlayers.length >= next.tournament.participantLimit) {
      throw new Error('TOURNAMENT_FULL');
    }

    const nameNorm = params.displayName.trim().toLowerCase();
    if (
      activePlayers.some(
        (p) => p.playerId !== params.playerId && p.displayName.trim().toLowerCase() === nameNorm
      )
    ) {
      throw new Error('DUPLICATE_DISPLAY_NAME');
    }

    if (existing) {
      existing.status = 'active';
      existing.displayName = params.displayName.trim();
      existing.joinedAt = nowIso;
      existing.lastSeenAt = nowIso;
      existing.ready = false;
    } else {
      next.players.push({
        id: createUuid(),
        tournamentId: next.tournament.id,
        playerId: params.playerId,
        displayName: params.displayName.trim(),
        status: 'active',
        joinedAt: nowIso,
        lastSeenAt: nowIso,
        ready: false,
        seedRank: null,
        byeCount: 0,
        finalRank: null,
      });
    }

    const newCount = next.players.filter((p) => p.status === 'active').length;
    next.tournament.status = newCount >= 4 ? 'ready_to_start' : 'waiting_room';
    next.tournament.totalRounds = getSwissRoundCount(newCount);
    next.standings = computeSwissStandings(next.players, next.matches, next.byes);
    next.isParticipant = true;

    return { snapshot: next, role: 'participant', rejoined: false };
  }

  public static setPlayerReady(
    snapshot: TournamentSnapshot,
    playerId: string,
    ready: boolean,
    nowIso: string = new Date().toISOString()
  ): TournamentSnapshot {
    const next = structuredClone(snapshot);
    next.serverNow = nowIso;
    if (next.tournament.phase !== 'lobby') throw new Error('TOURNAMENT_ALREADY_STARTED');
    const player = next.players.find((p) => p.playerId === playerId && p.status === 'active');
    if (!player) throw new Error('UNAUTHORIZED');
    player.ready = ready;
    player.lastSeenAt = nowIso;
    return next;
  }

  public static leaveTournament(
    snapshot: TournamentSnapshot,
    playerId: string,
    nowIso: string = new Date().toISOString()
  ): TournamentSnapshot {
    const next = structuredClone(snapshot);
    next.serverNow = nowIso;
    if (next.tournament.phase !== 'lobby') throw new Error('CANNOT_LEAVE_AFTER_START');
    if (next.tournament.hostId === playerId) throw new Error('HOST_MUST_CANCEL');
    const player = next.players.find((p) => p.playerId === playerId && p.status === 'active');
    if (player) {
      player.status = 'left';
      player.ready = false;
    }
    const activeCount = next.players.filter((p) => p.status === 'active').length;
    next.tournament.status = activeCount >= 4 ? 'ready_to_start' : 'waiting_room';
    next.tournament.totalRounds = getSwissRoundCount(activeCount);
    next.standings = computeSwissStandings(next.players, next.matches, next.byes);
    return next;
  }

  public static cancelTournament(
    snapshot: TournamentSnapshot,
    hostId: string,
    nowIso: string = new Date().toISOString()
  ): TournamentSnapshot {
    const next = structuredClone(snapshot);
    next.serverNow = nowIso;
    if (next.tournament.hostId !== hostId) throw new Error('ONLY_HOST_CAN_CANCEL');
    if (next.tournament.phase !== 'lobby') throw new Error('CANNOT_CANCEL_AFTER_START');
    next.tournament.status = 'cancelled';
    next.tournament.phase = 'cancelled';
    return next;
  }

  public static startTournament(
    snapshot: TournamentSnapshot,
    hostId: string,
    options?: { seedOrder?: string[]; nowIso?: string }
  ): TournamentSnapshot {
    const nowIso = options?.nowIso ?? new Date().toISOString();
    const next = structuredClone(snapshot);
    next.serverNow = nowIso;

    if (next.tournament.hostId !== hostId) throw new Error('ONLY_HOST_CAN_START');
    if (next.tournament.phase !== 'lobby') throw new Error('TOURNAMENT_ALREADY_STARTED');

    const active = next.players.filter((p) => p.status === 'active');
    if (active.length < TOURNAMENT_MIN_PARTICIPANTS) {
      throw new Error('MINIMUM_4_PLAYERS_REQUIRED');
    }
    if (active.length > next.tournament.participantLimit || active.length > TOURNAMENT_MAX_PARTICIPANTS) {
      throw new Error('PARTICIPANT_LIMIT_EXCEEDED');
    }

    // Assign random initial seed ranks once
    const shuffledIds = options?.seedOrder
      ? [...options.seedOrder]
      : active
          .map((p) => ({ id: p.playerId, r: Math.random() }))
          .sort((a, b) => a.r - b.r)
          .map((x) => x.id);

    shuffledIds.forEach((pid, idx) => {
      const p = active.find((ap) => ap.playerId === pid);
      if (p) p.seedRank = idx + 1;
    });

    next.tournament.status = 'in_progress';
    next.tournament.phase = 'swiss';
    next.tournament.totalRounds = getSwissRoundCount(active.length);
    next.tournament.currentRound = 1;
    next.tournament.startedAt = nowIso;

    LocalTournamentEngine.createSwissRound(next, 1, nowIso);
    return next;
  }

  private static createSwissRound(
    snapshot: TournamentSnapshot,
    roundNumber: number,
    nowIso: string
  ): void {
    const active = snapshot.players.filter((p) => p.status === 'active');
    snapshot.standings = computeSwissStandings(snapshot.players, snapshot.matches, snapshot.byes);

    const priorSwiss = snapshot.matches.filter((m) => m.matchType === 'swiss');
    const pairing = generateSwissRoundPairings(
      roundNumber,
      active,
      snapshot.standings,
      priorSwiss,
      snapshot.rounds
    );

    const roundId = createUuid();
    const round: TournamentRound = {
      id: roundId,
      tournamentId: snapshot.tournament.id,
      roundNumber,
      roundType: 'swiss',
      status: 'in_progress',
      startedAt: nowIso,
      completedAt: null,
    };
    snapshot.rounds.push(round);

    if (pairing.byePlayerId) {
      snapshot.byes.push({
        id: createUuid(),
        tournamentId: snapshot.tournament.id,
        roundId,
        playerId: pairing.byePlayerId,
        pointsAwarded: 1,
      });
      const bp = snapshot.players.find((p) => p.playerId === pairing.byePlayerId);
      if (bp) bp.byeCount += 1;
    }

    for (const pair of pairing.pairs) {
      snapshot.matches.push({
        id: createUuid(),
        tournamentId: snapshot.tournament.id,
        roundId,
        boardNumber: pair.boardNumber,
        matchType: 'swiss',
        tiebreakAttempt: 1,
        whitePlayerId: pair.whitePlayerId,
        blackPlayerId: pair.blackPlayerId,
        result: null,
        resultReason: null,
        status: 'in_progress',
        gameState: createInitialGameState(snapshot.tournament.timeControl, nowIso),
        startedAt: nowIso,
        completedAt: null,
      });
    }

    snapshot.standings = computeSwissStandings(snapshot.players, snapshot.matches, snapshot.byes);
  }

  public static submitMove(
    snapshot: TournamentSnapshot,
    params: {
      matchId: string;
      playerId: string;
      ply: number;
      from: Square;
      to: Square;
      promotion?: string;
      nowIso?: string;
    }
  ): TournamentSnapshot {
    const nowIso = params.nowIso ?? new Date().toISOString();
    const nowMs = Date.parse(nowIso);
    const next = structuredClone(snapshot);
    next.serverNow = nowIso;

    const match = next.matches.find((m) => m.id === params.matchId);
    if (!match) throw new Error('MATCH_NOT_FOUND');
    if (match.status === 'completed') throw new Error('MATCH_ALREADY_COMPLETED');

    const myColor =
      match.whitePlayerId === params.playerId
        ? 'w'
        : match.blackPlayerId === params.playerId
        ? 'b'
        : null;
    if (!myColor) throw new Error('NOT_A_MATCH_PARTICIPANT');

    if (match.gameState.turn !== myColor) throw new Error('NOT_YOUR_TURN');
    if (params.ply !== match.gameState.ply + 1) throw new Error('STALE_PLY');

    const isUnlimited = next.tournament.timeControl === 0 || next.tournament.timeControlId === 'unlimited';

    // Authoritative clock calculation (skipped in Unlimited mode)
    let whiteMs = match.gameState.whiteTimeMs;
    let blackMs = match.gameState.blackTimeMs;
    if (!isUnlimited) {
      const live = computeLiveClockMs(match.gameState, match.status, nowMs, false);
      const activeRemaining = myColor === 'w' ? live.whiteMs : live.blackMs;
      if (activeRemaining <= 0) {
        const chess = new Chess(match.gameState.fen);
        match.gameState.whiteTimeMs = myColor === 'w' ? 0 : live.whiteMs;
        match.gameState.blackTimeMs = myColor === 'b' ? 0 : live.blackMs;
        match.status = 'completed';
        match.result = chess.isInsufficientMaterial() ? 'draw' : myColor === 'w' ? 'black' : 'white';
        match.resultReason = 'timeout';
        match.completedAt = nowIso;
        LocalTournamentEngine.advanceIfRoundCompleted(next, nowIso);
        return next;
      }
      const incMs = next.tournament.increment * 1000;
      whiteMs = myColor === 'w' ? activeRemaining + incMs : match.gameState.whiteTimeMs;
      blackMs = myColor === 'b' ? activeRemaining + incMs : match.gameState.blackTimeMs;
    }

    // Reconstruct full chess history so threefold repetition / 50-move rule are evaluated accurately
    const chess = new Chess();
    for (const histMove of match.gameState.moves) {
      chess.move({
        from: histMove.from as Square,
        to: histMove.to as Square,
        promotion: histMove.promotion,
      });
    }
    const moveRes = chess.move({
      from: params.from,
      to: params.to,
      promotion: params.promotion,
    });
    if (!moveRes) throw new Error('ILLEGAL_MOVE');

    match.gameState = {
      fen: chess.fen(),
      turn: chess.turn(),
      ply: params.ply,
      moves: [
        ...match.gameState.moves,
        {
          from: params.from,
          to: params.to,
          promotion: moveRes.promotion,
          san: moveRes.san,
        },
      ],
      fenHistory: [...match.gameState.fenHistory, chess.fen()],
      drawOfferBy: null,
      whiteTimeMs: whiteMs,
      blackTimeMs: blackMs,
      lastMoveAt: nowIso,
    };

    const p = next.players.find((pl) => pl.playerId === params.playerId);
    if (p) p.lastSeenAt = nowIso;

    let result: TournamentMatchResult | null = null;
    let reason: TournamentResultReason | null = null;

    if (chess.isCheckmate()) {
      result = chess.turn() === 'w' ? 'black' : 'white';
      reason = 'checkmate';
    } else if (chess.isStalemate()) {
      result = 'draw';
      reason = 'stalemate';
    } else if (chess.isThreefoldRepetition()) {
      result = 'draw';
      reason = 'threefold_repetition';
    } else if (chess.isInsufficientMaterial()) {
      result = 'draw';
      reason = 'insufficient_material';
    } else if (chess.isDraw()) {
      result = 'draw';
      reason = 'fifty_moves';
    }

    if (result && reason) {
      match.status = 'completed';
      match.result = result;
      match.resultReason = reason;
      match.completedAt = nowIso;
      LocalTournamentEngine.advanceIfRoundCompleted(next, nowIso);
    }

    return next;
  }

  public static resignMatch(
    snapshot: TournamentSnapshot,
    matchId: string,
    playerId: string,
    nowIso: string = new Date().toISOString()
  ): TournamentSnapshot {
    const next = structuredClone(snapshot);
    next.serverNow = nowIso;
    const match = next.matches.find((m) => m.id === matchId);
    if (!match) throw new Error('MATCH_NOT_FOUND');
    if (match.status === 'completed') return next;

    if (match.whitePlayerId === playerId) match.result = 'black';
    else if (match.blackPlayerId === playerId) match.result = 'white';
    else throw new Error('NOT_A_MATCH_PARTICIPANT');

    match.status = 'completed';
    match.resultReason = 'resignation';
    match.completedAt = nowIso;
    LocalTournamentEngine.advanceIfRoundCompleted(next, nowIso);
    return next;
  }

  public static offerDraw(
    snapshot: TournamentSnapshot,
    matchId: string,
    playerId: string,
    nowIso: string = new Date().toISOString()
  ): TournamentSnapshot {
    const next = structuredClone(snapshot);
    next.serverNow = nowIso;
    const match = next.matches.find((m) => m.id === matchId);
    if (!match) throw new Error('MATCH_NOT_FOUND');
    if (match.status === 'completed') return next;

    const color =
      match.whitePlayerId === playerId
        ? 'w'
        : match.blackPlayerId === playerId
        ? 'b'
        : null;
    if (!color) throw new Error('NOT_A_MATCH_PARTICIPANT');

    match.gameState.drawOfferBy = color;
    return next;
  }

  public static respondDraw(
    snapshot: TournamentSnapshot,
    matchId: string,
    playerId: string,
    accept: boolean,
    nowIso: string = new Date().toISOString()
  ): TournamentSnapshot {
    const next = structuredClone(snapshot);
    next.serverNow = nowIso;
    const match = next.matches.find((m) => m.id === matchId);
    if (!match) throw new Error('MATCH_NOT_FOUND');
    if (match.status === 'completed') return next;

    const myColor =
      match.whitePlayerId === playerId
        ? 'w'
        : match.blackPlayerId === playerId
        ? 'b'
        : null;
    if (!myColor) throw new Error('NOT_A_MATCH_PARTICIPANT');
    if (!match.gameState.drawOfferBy || match.gameState.drawOfferBy === myColor) {
      throw new Error('NO_INCOMING_DRAW_OFFER');
    }

    match.gameState.drawOfferBy = null;
    if (accept) {
      match.status = 'completed';
      match.result = 'draw';
      match.resultReason = 'draw_agreed';
      match.completedAt = nowIso;
      LocalTournamentEngine.advanceIfRoundCompleted(next, nowIso);
    }
    return next;
  }

  public static claimTimeout(
    snapshot: TournamentSnapshot,
    matchId: string,
    playerId: string,
    nowIso: string = new Date().toISOString()
  ): TournamentSnapshot {
    const next = structuredClone(snapshot);
    next.serverNow = nowIso;
    const nowMs = Date.parse(nowIso);
    const match = next.matches.find((m) => m.id === matchId);
    if (!match) throw new Error('MATCH_NOT_FOUND');
    if (match.status === 'completed') return next;
    if (next.tournament.timeControl === 0 || next.tournament.timeControlId === 'unlimited') {
      throw new Error('UNLIMITED_TIME_CONTROL');
    }
    if (match.whitePlayerId !== playerId && match.blackPlayerId !== playerId) {
      throw new Error('NOT_A_MATCH_PARTICIPANT');
    }

    const live = computeLiveClockMs(match.gameState, match.status, nowMs, false);
    const turn = match.gameState.turn;
    const remaining = turn === 'w' ? live.whiteMs : live.blackMs;
    if (remaining > 0) {
      throw new Error('CLOCK_NOT_EXPIRED');
    }

    const chess = new Chess(match.gameState.fen);
    if (turn === 'w') match.gameState.whiteTimeMs = 0;
    else match.gameState.blackTimeMs = 0;

    match.status = 'completed';
    match.result = chess.isInsufficientMaterial()
      ? 'draw'
      : turn === 'w'
      ? 'black'
      : 'white';
    match.resultReason = 'timeout';
    match.completedAt = nowIso;

    LocalTournamentEngine.advanceIfRoundCompleted(next, nowIso);
    return next;
  }

  public static claimDisconnectForfeit(
    snapshot: TournamentSnapshot,
    matchId: string,
    playerId: string,
    nowIso: string = new Date().toISOString()
  ): TournamentSnapshot {
    const next = structuredClone(snapshot);
    next.serverNow = nowIso;
    const nowMs = Date.parse(nowIso);
    const match = next.matches.find((m) => m.id === matchId);
    if (!match) throw new Error('MATCH_NOT_FOUND');
    if (match.status === 'completed') return next;

    let oppId: string;
    let result: TournamentMatchResult;
    if (match.whitePlayerId === playerId) {
      oppId = match.blackPlayerId;
      result = 'white';
    } else if (match.blackPlayerId === playerId) {
      oppId = match.whitePlayerId;
      result = 'black';
    } else {
      throw new Error('NOT_A_MATCH_PARTICIPANT');
    }

    const opp = next.players.find((p) => p.playerId === oppId);
    if (opp) {
      const seenMs = Date.parse(opp.lastSeenAt);
      const elapsedSecs = Number.isFinite(seenMs) ? (nowMs - seenMs) / 1000 : 9999;
      if (elapsedSecs < next.tournament.forfeitGraceSeconds) {
        throw new Error('GRACE_PERIOD_NOT_ELAPSED');
      }
    }

    match.status = 'completed';
    match.result = result;
    match.resultReason = 'disconnect_forfeit';
    match.completedAt = nowIso;

    LocalTournamentEngine.advanceIfRoundCompleted(next, nowIso);
    return next;
  }

  public static updateHeartbeat(
    snapshot: TournamentSnapshot,
    playerId: string,
    nowIso: string = new Date().toISOString()
  ): TournamentSnapshot {
    const next = structuredClone(snapshot);
    next.serverNow = nowIso;
    const p = next.players.find((pl) => pl.playerId === playerId && pl.status === 'active');
    if (p) p.lastSeenAt = nowIso;
    return next;
  }

  public static advanceIfRoundCompleted(snapshot: TournamentSnapshot, nowIso: string): void {
    snapshot.standings = computeSwissStandings(snapshot.players, snapshot.matches, snapshot.byes);

    const activeRound = snapshot.rounds[snapshot.rounds.length - 1];
    if (!activeRound) return;

    const roundMatches = snapshot.matches.filter((m) => m.roundId === activeRound.id);
    const unresolved = roundMatches.some((m) => m.status !== 'completed');
    if (unresolved) return; // Strict barrier: wait until ALL matches in current round resolve

    activeRound.status = 'completed';
    activeRound.completedAt = activeRound.completedAt ?? nowIso;

    if (snapshot.tournament.phase === 'swiss') {
      if (snapshot.tournament.currentRound < snapshot.tournament.totalRounds) {
        const nextRoundNum = snapshot.tournament.currentRound + 1;
        snapshot.tournament.currentRound = nextRoundNum;
        snapshot.tournament.status = 'in_progress';
        LocalTournamentEngine.createSwissRound(snapshot, nextRoundNum, nowIso);
        return;
      }

      // All Swiss rounds complete -> evaluate Finalists or Playoff
      const qual = determineFinalistQualification(snapshot.standings, snapshot.matches);
      if (!qual.needsPlayoff && qual.finalists) {
        LocalTournamentEngine.createFinalMatch(
          snapshot,
          qual.finalists[0],
          qual.finalists[1],
          1,
          1,
          nowIso
        );
        snapshot.tournament.phase = 'final';
        snapshot.tournament.status = 'final_in_progress';
      } else {
        LocalTournamentEngine.startPlayoffRound(
          snapshot,
          qual.playoffContenders,
          1,
          qual.playoffContenders.length === 3 ? 101 : 1,
          nowIso
        );
        snapshot.tournament.phase = 'playoff';
        snapshot.tournament.status = 'in_progress';
      }
      return;
    }

    if (snapshot.tournament.phase === 'playoff') {
      const qual = determineFinalistQualification(snapshot.standings, snapshot.matches);
      const contenders = qual.playoffContenders;
      const lockedF1 = qual.lockedFinalist1;
      const latestMatch = roundMatches[roundMatches.length - 1];
      const currentAttempt = latestMatch?.tiebreakAttempt ?? 1;

      // 1. Two-player direct playoff (with reversed-color rematch on draw)
      if (contenders.length === 2) {
        if (latestMatch.result === 'draw') {
          LocalTournamentEngine.createPlayoffSingleMatch(
            snapshot,
            latestMatch.blackPlayerId,
            latestMatch.whitePlayerId,
            activeRound.roundNumber + 1,
            currentAttempt + 1,
            nowIso
          );
          return;
        }
        const winner =
          latestMatch.result === 'white'
            ? latestMatch.whitePlayerId
            : latestMatch.blackPlayerId;
        const f1 = lockedF1 ?? winner;
        const f2 = lockedF1
          ? winner
          : latestMatch.whitePlayerId === winner
          ? latestMatch.blackPlayerId
          : latestMatch.whitePlayerId;
        LocalTournamentEngine.createFinalMatch(snapshot, f1, f2, 1, 1, nowIso);
        snapshot.tournament.phase = 'final';
        snapshot.tournament.status = 'final_in_progress';
        return;
      }

      // 2. Bracket elimination phase (when >= 4 players tied, reducing down to <= 3)
      if (currentAttempt < 100) {
        const drawnMatches = roundMatches.filter((m) => m.result === 'draw');
        if (drawnMatches.length > 0) {
          // Replay only drawn matches with reversed colors
          const roundId = createUuid();
          snapshot.rounds.push({
            id: roundId,
            tournamentId: snapshot.tournament.id,
            roundNumber: activeRound.roundNumber + 1,
            roundType: 'playoff',
            status: 'in_progress',
            startedAt: nowIso,
            completedAt: null,
          });
          drawnMatches.forEach((dm, idx) => {
            snapshot.matches.push({
              id: createUuid(),
              tournamentId: snapshot.tournament.id,
              roundId,
              boardNumber: idx + 1,
              matchType: 'playoff',
              tiebreakAttempt: currentAttempt + 1,
              whitePlayerId: dm.blackPlayerId,
              blackPlayerId: dm.whitePlayerId,
              result: null,
              resultReason: null,
              status: 'in_progress',
              gameState: createInitialGameState(snapshot.tournament.timeControl, nowIso),
              startedAt: nowIso,
              completedAt: null,
            });
          });
          return;
        }

        // All bracket matches in current wave resolved decisively; compute remaining contenders
        const eliminated = new Set<string>();
        for (const m of snapshot.matches) {
          if (m.matchType === 'playoff' && m.tiebreakAttempt < 100 && m.status === 'completed') {
            if (m.result === 'white') eliminated.add(m.blackPlayerId);
            else if (m.result === 'black') eliminated.add(m.whitePlayerId);
          }
        }
        const remaining = contenders.filter((id) => !eliminated.has(id));

        if (lockedF1 && remaining.length === 1) {
          LocalTournamentEngine.createFinalMatch(snapshot, lockedF1, remaining[0], 1, 1, nowIso);
          snapshot.tournament.phase = 'final';
          snapshot.tournament.status = 'final_in_progress';
          return;
        }
        if (!lockedF1 && remaining.length === 2) {
          LocalTournamentEngine.createFinalMatch(snapshot, remaining[0], remaining[1], 1, 1, nowIso);
          snapshot.tournament.phase = 'final';
          snapshot.tournament.status = 'final_in_progress';
          return;
        }
        if (remaining.length >= 4 || (lockedF1 && remaining.length === 2)) {
          LocalTournamentEngine.startPlayoffRound(
            snapshot,
            remaining,
            activeRound.roundNumber + 1,
            1,
            nowIso
          );
          return;
        }

        // remaining.length === 3 -> start fair 3-player mini round-robin (tiebreakAttempt = 101)
        LocalTournamentEngine.createPlayoffSingleMatch(
          snapshot,
          remaining[0],
          remaining[1],
          activeRound.roundNumber + 1,
          101,
          nowIso
        );
        return;
      }

      // 3. Three-player mini-round-robin phase (tiebreakAttempt >= 100)
      const eliminatedBeforeRR = new Set<string>();
      for (const m of snapshot.matches) {
        if (m.matchType === 'playoff' && m.tiebreakAttempt < 100 && m.status === 'completed') {
          if (m.result === 'white') eliminatedBeforeRR.add(m.blackPlayerId);
          else if (m.result === 'black') eliminatedBeforeRR.add(m.whitePlayerId);
        }
      }
      const rrContenders = contenders.filter((id) => !eliminatedBeforeRR.has(id));

      const cycleMatches = snapshot.matches.filter(
        (m) => m.matchType === 'playoff' && m.tiebreakAttempt === currentAttempt
      );
      const playedPairs = new Set(
        cycleMatches.map((m) =>
          m.whitePlayerId < m.blackPlayerId
            ? `${m.whitePlayerId}:${m.blackPlayerId}`
            : `${m.blackPlayerId}:${m.whitePlayerId}`
        )
      );

      let nextPair: [string, string] | null = null;
      for (let i = 0; i < rrContenders.length && !nextPair; i++) {
        for (let j = i + 1; j < rrContenders.length; j++) {
          const a = rrContenders[i];
          const b = rrContenders[j];
          const key = a < b ? `${a}:${b}` : `${b}:${a}`;
          if (!playedPairs.has(key)) {
            nextPair = [a, b];
            break;
          }
        }
      }

      if (nextPair) {
        LocalTournamentEngine.createPlayoffSingleMatch(
          snapshot,
          nextPair[0],
          nextPair[1],
          activeRound.roundNumber + 1,
          currentAttempt,
          nowIso
        );
        return;
      }

      // Evaluate mini-round-robin standings
      const poScores = new Map<string, number>(rrContenders.map((id) => [id, 0]));
      for (const m of cycleMatches) {
        if (m.result === 'white') {
          poScores.set(m.whitePlayerId, (poScores.get(m.whitePlayerId) ?? 0) + 1);
        } else if (m.result === 'black') {
          poScores.set(m.blackPlayerId, (poScores.get(m.blackPlayerId) ?? 0) + 1);
        } else if (m.result === 'draw') {
          poScores.set(m.whitePlayerId, (poScores.get(m.whitePlayerId) ?? 0) + 0.5);
          poScores.set(m.blackPlayerId, (poScores.get(m.blackPlayerId) ?? 0) + 0.5);
        }
      }

      const sorted = [...rrContenders].sort(
        (a, b) => (poScores.get(b) ?? 0) - (poScores.get(a) ?? 0)
      );
      const s0 = poScores.get(sorted[0]) ?? 0;
      const s1 = poScores.get(sorted[1]) ?? 0;
      const s2 = sorted.length > 2 ? (poScores.get(sorted[2]) ?? -1) : -1;

      if (lockedF1) {
        if (s0 > s1) {
          LocalTournamentEngine.createFinalMatch(snapshot, lockedF1, sorted[0], 1, 1, nowIso);
          snapshot.tournament.phase = 'final';
          snapshot.tournament.status = 'final_in_progress';
          return;
        }
      } else {
        if (s1 > s2) {
          LocalTournamentEngine.createFinalMatch(snapshot, sorted[0], sorted[1], 1, 1, nowIso);
          snapshot.tournament.phase = 'final';
          snapshot.tournament.status = 'final_in_progress';
          return;
        }
      }

      // Still tied -> start reversed-color mini-RR cycle
      LocalTournamentEngine.createPlayoffSingleMatch(
        snapshot,
        rrContenders[1],
        rrContenders[0],
        activeRound.roundNumber + 1,
        currentAttempt + 1,
        nowIso
      );
      return;
    }

    if (snapshot.tournament.phase === 'final') {
      const finalMatch = roundMatches[0];
      if (!finalMatch) return;

      if (finalMatch.result === 'draw') {
        LocalTournamentEngine.createFinalMatch(
          snapshot,
          finalMatch.blackPlayerId,
          finalMatch.whitePlayerId,
          activeRound.roundNumber + 1,
          finalMatch.tiebreakAttempt + 1,
          nowIso
        );
        return;
      }

      const championId =
        finalMatch.result === 'white'
          ? finalMatch.whitePlayerId
          : finalMatch.blackPlayerId;
      const runnerUpId =
        finalMatch.result === 'white'
          ? finalMatch.blackPlayerId
          : finalMatch.whitePlayerId;

      snapshot.tournament.championPlayerId = championId;
      snapshot.tournament.runnerUpPlayerId = runnerUpId;
      snapshot.tournament.phase = 'completed';
      snapshot.tournament.status = 'completed';
      snapshot.tournament.completedAt = nowIso;

      // Persist final ranks 1..N
      const champPlayer = snapshot.players.find((p) => p.playerId === championId);
      const runnerPlayer = snapshot.players.find((p) => p.playerId === runnerUpId);
      if (champPlayer) champPlayer.finalRank = 1;
      if (runnerPlayer) runnerPlayer.finalRank = 2;

      let rankCursor = 3;
      for (const st of snapshot.standings) {
        if (st.playerId === championId || st.playerId === runnerUpId) continue;
        const p = snapshot.players.find((pl) => pl.playerId === st.playerId);
        if (p) p.finalRank = rankCursor++;
      }

      snapshot.standings = computeSwissStandings(snapshot.players, snapshot.matches, snapshot.byes);
    }
  }

  private static startPlayoffRound(
    snapshot: TournamentSnapshot,
    contenders: string[],
    roundNumber: number,
    attempt: number,
    nowIso: string
  ): void {
    const roundId = createUuid();
    snapshot.rounds.push({
      id: roundId,
      tournamentId: snapshot.tournament.id,
      roundNumber,
      roundType: 'playoff',
      status: 'in_progress',
      startedAt: nowIso,
      completedAt: null,
    });

    let board = 1;
    for (let i = 0; i + 1 < contenders.length; i += 2) {
      snapshot.matches.push({
        id: createUuid(),
        tournamentId: snapshot.tournament.id,
        roundId,
        boardNumber: board++,
        matchType: 'playoff',
        tiebreakAttempt: attempt,
        whitePlayerId: contenders[i],
        blackPlayerId: contenders[i + 1],
        result: null,
        resultReason: null,
        status: 'in_progress',
        gameState: createInitialGameState(snapshot.tournament.timeControl, nowIso),
        startedAt: nowIso,
        completedAt: null,
      });
    }
  }

  private static createPlayoffSingleMatch(
    snapshot: TournamentSnapshot,
    whitePlayerId: string,
    blackPlayerId: string,
    roundNumber: number,
    attempt: number,
    nowIso: string
  ): void {
    const roundId = createUuid();
    snapshot.rounds.push({
      id: roundId,
      tournamentId: snapshot.tournament.id,
      roundNumber,
      roundType: 'playoff',
      status: 'in_progress',
      startedAt: nowIso,
      completedAt: null,
    });

    snapshot.matches.push({
      id: createUuid(),
      tournamentId: snapshot.tournament.id,
      roundId,
      boardNumber: 1,
      matchType: 'playoff',
      tiebreakAttempt: attempt,
      whitePlayerId,
      blackPlayerId,
      result: null,
      resultReason: null,
      status: 'in_progress',
      gameState: createInitialGameState(snapshot.tournament.timeControl, nowIso),
      startedAt: nowIso,
      completedAt: null,
    });
  }

  private static createFinalMatch(
    snapshot: TournamentSnapshot,
    whitePlayerId: string,
    blackPlayerId: string,
    roundNumber: number,
    attempt: number,
    nowIso: string
  ): void {
    const roundId = createUuid();
    snapshot.rounds.push({
      id: roundId,
      tournamentId: snapshot.tournament.id,
      roundNumber,
      roundType: 'final',
      status: 'in_progress',
      startedAt: nowIso,
      completedAt: null,
    });

    snapshot.matches.push({
      id: createUuid(),
      tournamentId: snapshot.tournament.id,
      roundId,
      boardNumber: 1,
      matchType: 'final',
      tiebreakAttempt: attempt,
      whitePlayerId,
      blackPlayerId,
      result: null,
      resultReason: null,
      status: 'in_progress',
      gameState: createInitialGameState(snapshot.tournament.timeControl, nowIso),
      startedAt: nowIso,
      completedAt: null,
    });
  }
}
