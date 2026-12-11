import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Square } from 'chess.js';
import { getSupabaseClient, isSupabaseConfigured } from '../../utils/supabase';
import {
  LocalTournamentEngine,
  createSecretToken,
  createUuid,
} from '../engine/tournamentEngine';
import type {
  TournamentIdentity,
  TournamentSnapshot,
  TournamentTimeControl,
} from '../types';

export type TournamentBackendMode =
  | 'supabase'
  | 'local_fallback_unmigrated'
  | 'local_unconfigured';

const IDENTITY_STORAGE_KEY = 'chess_tournament_tab_identity_v1';
const PROFILES_STORAGE_KEY = 'chess_tournament_profiles_v1';
const ACTIVE_SESSION_STORAGE_KEY = 'chess_tournament_tab_active_v1';
const LOCAL_STORE_KEY = 'chess_tournament_local_store_v1';
const LOCAL_BC_CHANNEL = 'chess-tournament-local-sync';

export interface ActiveTournamentSession {
  roomCode: string;
  role: 'participant' | 'spectator';
}

function readProfilesMap(): Record<string, { playerId: string; playerSecret: string }> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(PROFILES_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, { playerId: string; playerSecret: string }>) : {};
  } catch {
    return {};
  }
}

function saveRoomProfile(roomCode: string, displayName: string, identity: TournamentIdentity): void {
  if (typeof window === 'undefined' || !roomCode || !displayName.trim()) return;
  try {
    const map = readProfilesMap();
    map[`${roomCode.toUpperCase()}:${displayName.trim().toLowerCase()}`] = {
      playerId: identity.playerId,
      playerSecret: identity.playerSecret,
    };
    localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function getSavedRoomProfile(
  roomCode: string,
  displayName: string
): { playerId: string; playerSecret: string } | null {
  if (!roomCode || !displayName.trim()) return null;
  const map = readProfilesMap();
  return map[`${roomCode.toUpperCase()}:${displayName.trim().toLowerCase()}`] ?? null;
}

export function getOrCreateTournamentIdentity(preferredName?: string): TournamentIdentity {
  if (typeof window === 'undefined') {
    return {
      playerId: createUuid(),
      playerSecret: createSecretToken(),
      displayName: preferredName || 'Player',
    };
  }

  try {
    const raw = sessionStorage.getItem(IDENTITY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TournamentIdentity>;
      if (parsed.playerId && parsed.playerSecret) {
        const next: TournamentIdentity = {
          playerId: parsed.playerId,
          playerSecret: parsed.playerSecret,
          displayName: preferredName?.trim() || parsed.displayName || '',
        };
        if (preferredName?.trim()) {
          sessionStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(next));
        }
        return next;
      }
    }
  } catch {
    // Recreate identity cleanly
  }

  const created: TournamentIdentity = {
    playerId: createUuid(),
    playerSecret: createSecretToken(),
    displayName: preferredName?.trim() || '',
  };
  sessionStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(created));
  return created;
}

export function saveTournamentDisplayName(displayName: string): TournamentIdentity {
  return getOrCreateTournamentIdentity(displayName);
}

export function setTabTournamentIdentity(identity: TournamentIdentity): void {
  if (typeof window === 'undefined') return;
  sessionStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(identity));
}

export function getActiveTournamentSession(): ActiveTournamentSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveTournamentSession>;
    if (parsed.roomCode) {
      return {
        roomCode: parsed.roomCode.toUpperCase(),
        role: parsed.role === 'spectator' ? 'spectator' : 'participant',
      };
    }
  } catch {
    // ignore corrupt storage
  }
  return null;
}

export function saveActiveTournamentSession(session: ActiveTournamentSession | null): void {
  if (typeof window === 'undefined') return;
  if (!session) {
    sessionStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
    return;
  }
  sessionStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function mapTournamentError(err: unknown): string {
  const rawMsg =
    typeof err === 'string'
      ? err
      : err && typeof err === 'object' && 'message' in err
      ? String((err as { message: unknown }).message)
      : 'Unexpected tournament error.';

  if (rawMsg.includes('TOURNAMENT_NOT_FOUND')) {
    return 'No tournament found with that room code. Double-check the code and try again.';
  }
  if (rawMsg.includes('TOURNAMENT_CANCELLED')) {
    return 'This tournament was cancelled by the host.';
  }
  if (rawMsg.includes('TOURNAMENT_FULL')) {
    return 'This tournament is already full (maximum capacity reached).';
  }
  if (rawMsg.includes('TOURNAMENT_ALREADY_STARTED')) {
    return 'This tournament has already started. New players cannot join as participants.';
  }
  if (rawMsg.includes('DUPLICATE_DISPLAY_NAME')) {
    return 'That player name is already used in this lobby. Choose a different name.';
  }
  if (rawMsg.includes('MINIMUM_4_PLAYERS_REQUIRED')) {
    return 'At least 4 players are required to start a Swiss tournament.';
  }
  if (rawMsg.includes('ALREADY_PARTICIPATING_AUTH_MISMATCH')) {
    return 'You appear to be registered with different session credentials for this tournament.';
  }
  if (rawMsg.includes('HOST_MUST_CANCEL')) {
    return 'As host, use "Cancel Tournament" to close the waiting lobby.';
  }
  if (rawMsg.includes('CANNOT_LEAVE_AFTER_START')) {
    return 'You cannot leave after the tournament has started.';
  }
  if (rawMsg.includes('NOT_YOUR_TURN')) {
    return 'Please wait — it is not your turn.';
  }
  if (rawMsg.includes('STALE_PLY')) {
    return 'Position updated — synchronizing latest board state.';
  }
  if (rawMsg.includes('CLOCK_NOT_EXPIRED')) {
    return 'Server clock has not expired yet.';
  }
  if (rawMsg.includes('UNLIMITED_TIME_CONTROL')) {
    return 'Timeout cannot be claimed in Unlimited time mode.';
  }
  if (rawMsg.includes('GRACE_PERIOD_NOT_ELAPSED')) {
    return 'Opponent is still within the 60-second reconnection grace period.';
  }
  if (rawMsg.includes('MATCH_ALREADY_COMPLETED')) {
    return 'This match result has already been recorded.';
  }
  return rawMsg;
}

function isSupabaseSchemaMissingError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code: unknown }).code) : '';
  const msg = 'message' in err ? String((err as { message: unknown }).message) : '';
  return (
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    code === '42883' ||
    code === '42P01' ||
    msg.includes('Could not find the function') ||
    msg.includes('Could not find the table') ||
    msg.includes('schema cache') ||
    msg.includes('Failed to fetch') ||
    msg.includes('NetworkError') ||
    msg.includes('fetch failed')
  );
}

// -----------------------------------------------------------------------------
// Local Multi-Tab Store (used when Supabase is unconfigured or schema not migrated yet)
// -----------------------------------------------------------------------------

interface LocalTournamentStore {
  byCode: Record<string, TournamentSnapshot>;
}

function readLocalStore(): LocalTournamentStore {
  if (typeof window === 'undefined') return { byCode: {} };
  try {
    const raw = localStorage.getItem(LOCAL_STORE_KEY);
    if (!raw) return { byCode: {} };
    const parsed = JSON.parse(raw) as LocalTournamentStore;
    return parsed?.byCode ? parsed : { byCode: {} };
  } catch {
    return { byCode: {} };
  }
}

function writeLocalStore(store: LocalTournamentStore): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(store));
}

function findLocalByTournamentId(
  store: LocalTournamentStore,
  tournamentId: string
): { code: string; snapshot: TournamentSnapshot } | null {
  for (const [code, snap] of Object.entries(store.byCode)) {
    if (snap.tournament.id === tournamentId) {
      return { code, snapshot: snap };
    }
  }
  return null;
}

function findLocalByMatchId(
  store: LocalTournamentStore,
  matchId: string
): { code: string; snapshot: TournamentSnapshot } | null {
  for (const [code, snap] of Object.entries(store.byCode)) {
    if (snap.matches.some((m) => m.id === matchId)) {
      return { code, snapshot: snap };
    }
  }
  return null;
}

function broadcastLocalSync(roomCode: string): void {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return;
  try {
    const bc = new BroadcastChannel(LOCAL_BC_CHANNEL);
    bc.postMessage({ type: 'sync', roomCode: roomCode.toUpperCase() });
    bc.close();
  } catch {
    // ignore
  }
}

// -----------------------------------------------------------------------------
// Unified Tournament Service (Supabase Authoritative RPCs + Realtime, with clean fallback)
// -----------------------------------------------------------------------------

let detectedUnmigrated = false;

export function getResolvedBackendMode(): TournamentBackendMode {
  if (!isSupabaseConfigured()) return 'local_unconfigured';
  if (detectedUnmigrated) return 'local_fallback_unmigrated';
  return 'supabase';
}

export async function createTournament(params: {
  name: string;
  hostId: string;
  hostName: string;
  playerSecret: string;
  participantLimit: number;
  timeControl: TournamentTimeControl;
}): Promise<{ tournamentId: string; roomCode: string; backendMode: TournamentBackendMode }> {
  const client = getSupabaseClient();
  if (client && !detectedUnmigrated) {
    const { data, error } = await client.rpc('create_tournament', {
      p_name: params.name,
      p_host_id: params.hostId,
      p_host_name: params.hostName,
      p_player_secret: params.playerSecret,
      p_participant_limit: params.participantLimit,
      p_time_control_id: params.timeControl.id,
      p_time_control: params.timeControl.initialSeconds,
      p_increment: params.timeControl.incrementSeconds,
    });

    if (!error && data) {
      const res = data as { tournament_id: string; room_code: string };
      saveRoomProfile(res.room_code, params.hostName, {
        playerId: params.hostId,
        playerSecret: params.playerSecret,
        displayName: params.hostName,
      });
      return {
        tournamentId: res.tournament_id,
        roomCode: res.room_code,
        backendMode: 'supabase',
      };
    }

    if (!isSupabaseSchemaMissingError(error)) {
      throw new Error(mapTournamentError(error));
    }
    detectedUnmigrated = true;
  }

  const store = readLocalStore();
  const existingCodes = new Set(Object.keys(store.byCode));
  const snapshot = LocalTournamentEngine.createTournament({
    name: params.name,
    hostId: params.hostId,
    hostName: params.hostName,
    participantLimit: params.participantLimit,
    timeControl: params.timeControl,
    existingRoomCodes: existingCodes,
  });
  store.byCode[snapshot.tournament.roomCode] = snapshot;
  writeLocalStore(store);
  saveRoomProfile(snapshot.tournament.roomCode, params.hostName, {
    playerId: params.hostId,
    playerSecret: params.playerSecret,
    displayName: params.hostName,
  });
  broadcastLocalSync(snapshot.tournament.roomCode);

  return {
    tournamentId: snapshot.tournament.id,
    roomCode: snapshot.tournament.roomCode,
    backendMode: getResolvedBackendMode(),
  };
}

export async function joinTournament(params: {
  roomCode: string;
  playerId: string;
  displayName: string;
  playerSecret: string;
  asSpectator?: boolean;
}): Promise<{
  tournamentId: string;
  roomCode: string;
  role: 'participant' | 'spectator';
  rejoined: boolean;
  backendMode: TournamentBackendMode;
}> {
  const code = params.roomCode.trim().toUpperCase();
  const client = getSupabaseClient();

  if (client && !detectedUnmigrated) {
    const { data, error } = await client.rpc('join_tournament', {
      p_room_code: code,
      p_player_id: params.playerId,
      p_display_name: params.displayName,
      p_player_secret: params.playerSecret,
      p_as_spectator: Boolean(params.asSpectator),
    });

    if (!error && data) {
      const res = data as {
        tournament_id: string;
        room_code: string;
        role: 'participant' | 'spectator';
        rejoined: boolean;
      };
      if (res.role === 'participant') {
        saveRoomProfile(res.room_code, params.displayName, {
          playerId: params.playerId,
          playerSecret: params.playerSecret,
          displayName: params.displayName,
        });
      }
      return {
        tournamentId: res.tournament_id,
        roomCode: res.room_code,
        role: res.role,
        rejoined: res.rejoined,
        backendMode: 'supabase',
      };
    }

    if (!isSupabaseSchemaMissingError(error)) {
      throw new Error(mapTournamentError(error));
    }
    detectedUnmigrated = true;
  }

  const store = readLocalStore();
  const existingSnap = store.byCode[code];
  if (!existingSnap) {
    throw new Error(mapTournamentError('TOURNAMENT_NOT_FOUND'));
  }

  try {
    const joined = LocalTournamentEngine.joinTournament(existingSnap, {
      playerId: params.playerId,
      displayName: params.displayName,
      asSpectator: params.asSpectator,
    });
    store.byCode[code] = joined.snapshot;
    writeLocalStore(store);
    if (joined.role === 'participant') {
      saveRoomProfile(code, params.displayName, {
        playerId: params.playerId,
        playerSecret: params.playerSecret,
        displayName: params.displayName,
      });
    }
    broadcastLocalSync(code);

    return {
      tournamentId: joined.snapshot.tournament.id,
      roomCode: code,
      role: joined.role,
      rejoined: joined.rejoined,
      backendMode: getResolvedBackendMode(),
    };
  } catch (err) {
    throw new Error(mapTournamentError(err));
  }
}

export async function getTournamentState(params: {
  roomCode: string;
  playerId: string;
  playerSecret: string;
}): Promise<{ snapshot: TournamentSnapshot | null; backendMode: TournamentBackendMode }> {
  const code = params.roomCode.trim().toUpperCase();
  const client = getSupabaseClient();

  if (client && !detectedUnmigrated) {
    const { data, error } = await client.rpc('get_tournament_state', {
      p_room_code: code,
      p_player_id: params.playerId,
      p_player_secret: params.playerSecret,
    });

    if (!error) {
      return {
        snapshot: (data as TournamentSnapshot | null) ?? null,
        backendMode: 'supabase',
      };
    }

    if (!isSupabaseSchemaMissingError(error)) {
      throw new Error(mapTournamentError(error));
    }
    detectedUnmigrated = true;
  }

  const store = readLocalStore();
  const snap = store.byCode[code] ?? null;
  if (!snap) {
    return { snapshot: null, backendMode: getResolvedBackendMode() };
  }

  const cloned = structuredClone(snap);
  cloned.serverNow = new Date().toISOString();
  cloned.isParticipant = cloned.players.some(
    (p) => p.playerId === params.playerId && p.status === 'active'
  );
  return { snapshot: cloned, backendMode: getResolvedBackendMode() };
}

export async function setPlayerReady(params: {
  tournamentId: string;
  roomCode: string;
  playerId: string;
  playerSecret: string;
  ready: boolean;
}): Promise<void> {
  const client = getSupabaseClient();
  if (client && !detectedUnmigrated) {
    const { error } = await client.rpc('set_player_ready', {
      p_tournament_id: params.tournamentId,
      p_player_id: params.playerId,
      p_player_secret: params.playerSecret,
      p_ready: params.ready,
    });
    if (!error) return;
    if (!isSupabaseSchemaMissingError(error)) throw new Error(mapTournamentError(error));
    detectedUnmigrated = true;
  }

  const store = readLocalStore();
  const entry = findLocalByTournamentId(store, params.tournamentId);
  if (!entry) throw new Error(mapTournamentError('TOURNAMENT_NOT_FOUND'));
  store.byCode[entry.code] = LocalTournamentEngine.setPlayerReady(
    entry.snapshot,
    params.playerId,
    params.ready
  );
  writeLocalStore(store);
  broadcastLocalSync(params.roomCode);
}

export async function leaveTournament(params: {
  tournamentId: string;
  roomCode: string;
  playerId: string;
  playerSecret: string;
}): Promise<void> {
  const client = getSupabaseClient();
  if (client && !detectedUnmigrated) {
    const { error } = await client.rpc('leave_tournament', {
      p_tournament_id: params.tournamentId,
      p_player_id: params.playerId,
      p_player_secret: params.playerSecret,
    });
    if (!error) return;
    if (!isSupabaseSchemaMissingError(error)) throw new Error(mapTournamentError(error));
    detectedUnmigrated = true;
  }

  const store = readLocalStore();
  const entry = findLocalByTournamentId(store, params.tournamentId);
  if (!entry) return;
  store.byCode[entry.code] = LocalTournamentEngine.leaveTournament(
    entry.snapshot,
    params.playerId
  );
  writeLocalStore(store);
  broadcastLocalSync(params.roomCode);
}

export async function cancelTournament(params: {
  tournamentId: string;
  roomCode: string;
  hostId: string;
  playerSecret: string;
}): Promise<void> {
  const client = getSupabaseClient();
  if (client && !detectedUnmigrated) {
    const { error } = await client.rpc('cancel_tournament', {
      p_tournament_id: params.tournamentId,
      p_host_id: params.hostId,
      p_player_secret: params.playerSecret,
    });
    if (!error) return;
    if (!isSupabaseSchemaMissingError(error)) throw new Error(mapTournamentError(error));
    detectedUnmigrated = true;
  }

  const store = readLocalStore();
  const entry = findLocalByTournamentId(store, params.tournamentId);
  if (!entry) throw new Error(mapTournamentError('TOURNAMENT_NOT_FOUND'));
  store.byCode[entry.code] = LocalTournamentEngine.cancelTournament(
    entry.snapshot,
    params.hostId
  );
  writeLocalStore(store);
  broadcastLocalSync(params.roomCode);
}

export async function startTournament(params: {
  tournamentId: string;
  roomCode: string;
  hostId: string;
  playerSecret: string;
}): Promise<void> {
  const client = getSupabaseClient();
  if (client && !detectedUnmigrated) {
    const { error } = await client.rpc('start_tournament', {
      p_tournament_id: params.tournamentId,
      p_host_id: params.hostId,
      p_player_secret: params.playerSecret,
    });
    if (!error) return;
    if (!isSupabaseSchemaMissingError(error)) throw new Error(mapTournamentError(error));
    detectedUnmigrated = true;
  }

  const store = readLocalStore();
  const entry = findLocalByTournamentId(store, params.tournamentId);
  if (!entry) throw new Error(mapTournamentError('TOURNAMENT_NOT_FOUND'));
  try {
    store.byCode[entry.code] = LocalTournamentEngine.startTournament(
      entry.snapshot,
      params.hostId
    );
    writeLocalStore(store);
    broadcastLocalSync(params.roomCode);
  } catch (err) {
    throw new Error(mapTournamentError(err));
  }
}

export async function updatePlayerHeartbeat(params: {
  tournamentId: string;
  roomCode: string;
  playerId: string;
  playerSecret: string;
}): Promise<void> {
  const client = getSupabaseClient();
  if (client && !detectedUnmigrated) {
    const { error } = await client.rpc('update_player_heartbeat', {
      p_tournament_id: params.tournamentId,
      p_player_id: params.playerId,
      p_player_secret: params.playerSecret,
    });
    if (!error) return;
    if (!isSupabaseSchemaMissingError(error)) return;
    detectedUnmigrated = true;
  }

  const store = readLocalStore();
  const entry = findLocalByTournamentId(store, params.tournamentId);
  if (!entry) return;
  store.byCode[entry.code] = LocalTournamentEngine.updateHeartbeat(
    entry.snapshot,
    params.playerId
  );
  writeLocalStore(store);
  broadcastLocalSync(params.roomCode);
}

export async function submitTournamentMove(params: {
  matchId: string;
  roomCode: string;
  playerId: string;
  playerSecret: string;
  ply: number;
  from: Square;
  to: Square;
  promotion?: string;
  san: string;
  nextFen: string;
  claimResult: string | null;
  claimReason: string | null;
}): Promise<void> {
  const client = getSupabaseClient();
  if (client && !detectedUnmigrated) {
    const { error } = await client.rpc('submit_tournament_move', {
      p_match_id: params.matchId,
      p_player_id: params.playerId,
      p_player_secret: params.playerSecret,
      p_ply: params.ply,
      p_from: params.from,
      p_to: params.to,
      p_promotion: params.promotion ?? null,
      p_san: params.san,
      p_next_fen: params.nextFen,
      p_claim_result: params.claimResult,
      p_claim_reason: params.claimReason,
    });
    if (!error) return;
    if (!isSupabaseSchemaMissingError(error)) throw new Error(mapTournamentError(error));
    detectedUnmigrated = true;
  }

  const store = readLocalStore();
  const entry = findLocalByMatchId(store, params.matchId);
  if (!entry) throw new Error(mapTournamentError('MATCH_NOT_FOUND'));
  try {
    store.byCode[entry.code] = LocalTournamentEngine.submitMove(entry.snapshot, {
      matchId: params.matchId,
      playerId: params.playerId,
      ply: params.ply,
      from: params.from,
      to: params.to,
      promotion: params.promotion,
    });
    writeLocalStore(store);
    broadcastLocalSync(params.roomCode);
  } catch (err) {
    throw new Error(mapTournamentError(err));
  }
}

export async function resignTournamentMatch(params: {
  matchId: string;
  roomCode: string;
  playerId: string;
  playerSecret: string;
}): Promise<void> {
  const client = getSupabaseClient();
  if (client && !detectedUnmigrated) {
    const { error } = await client.rpc('resign_tournament_match', {
      p_match_id: params.matchId,
      p_player_id: params.playerId,
      p_player_secret: params.playerSecret,
    });
    if (!error) return;
    if (!isSupabaseSchemaMissingError(error)) throw new Error(mapTournamentError(error));
    detectedUnmigrated = true;
  }

  const store = readLocalStore();
  const entry = findLocalByMatchId(store, params.matchId);
  if (!entry) throw new Error(mapTournamentError('MATCH_NOT_FOUND'));
  store.byCode[entry.code] = LocalTournamentEngine.resignMatch(
    entry.snapshot,
    params.matchId,
    params.playerId
  );
  writeLocalStore(store);
  broadcastLocalSync(params.roomCode);
}

export async function offerTournamentDraw(params: {
  matchId: string;
  roomCode: string;
  playerId: string;
  playerSecret: string;
}): Promise<void> {
  const client = getSupabaseClient();
  if (client && !detectedUnmigrated) {
    const { error } = await client.rpc('offer_tournament_draw', {
      p_match_id: params.matchId,
      p_player_id: params.playerId,
      p_player_secret: params.playerSecret,
    });
    if (!error) return;
    if (!isSupabaseSchemaMissingError(error)) throw new Error(mapTournamentError(error));
    detectedUnmigrated = true;
  }

  const store = readLocalStore();
  const entry = findLocalByMatchId(store, params.matchId);
  if (!entry) throw new Error(mapTournamentError('MATCH_NOT_FOUND'));
  store.byCode[entry.code] = LocalTournamentEngine.offerDraw(
    entry.snapshot,
    params.matchId,
    params.playerId
  );
  writeLocalStore(store);
  broadcastLocalSync(params.roomCode);
}

export async function respondTournamentDraw(params: {
  matchId: string;
  roomCode: string;
  playerId: string;
  playerSecret: string;
  accept: boolean;
}): Promise<void> {
  const client = getSupabaseClient();
  if (client && !detectedUnmigrated) {
    const { error } = await client.rpc('respond_tournament_draw', {
      p_match_id: params.matchId,
      p_player_id: params.playerId,
      p_player_secret: params.playerSecret,
      p_accept: params.accept,
    });
    if (!error) return;
    if (!isSupabaseSchemaMissingError(error)) throw new Error(mapTournamentError(error));
    detectedUnmigrated = true;
  }

  const store = readLocalStore();
  const entry = findLocalByMatchId(store, params.matchId);
  if (!entry) throw new Error(mapTournamentError('MATCH_NOT_FOUND'));
  store.byCode[entry.code] = LocalTournamentEngine.respondDraw(
    entry.snapshot,
    params.matchId,
    params.playerId,
    params.accept
  );
  writeLocalStore(store);
  broadcastLocalSync(params.roomCode);
}

export async function claimTournamentTimeout(params: {
  matchId: string;
  roomCode: string;
  playerId: string;
  playerSecret: string;
  insufficientMaterial: boolean;
}): Promise<void> {
  const client = getSupabaseClient();
  if (client && !detectedUnmigrated) {
    const { error } = await client.rpc('claim_tournament_timeout', {
      p_match_id: params.matchId,
      p_player_id: params.playerId,
      p_player_secret: params.playerSecret,
      p_insufficient_material: params.insufficientMaterial,
    });
    if (!error) return;
    if (!isSupabaseSchemaMissingError(error)) throw new Error(mapTournamentError(error));
    detectedUnmigrated = true;
  }

  const store = readLocalStore();
  const entry = findLocalByMatchId(store, params.matchId);
  if (!entry) throw new Error(mapTournamentError('MATCH_NOT_FOUND'));
  try {
    store.byCode[entry.code] = LocalTournamentEngine.claimTimeout(
      entry.snapshot,
      params.matchId,
      params.playerId
    );
    writeLocalStore(store);
    broadcastLocalSync(params.roomCode);
  } catch (err) {
    throw new Error(mapTournamentError(err));
  }
}

export async function claimDisconnectForfeit(params: {
  matchId: string;
  roomCode: string;
  playerId: string;
  playerSecret: string;
}): Promise<void> {
  const client = getSupabaseClient();
  if (client && !detectedUnmigrated) {
    const { error } = await client.rpc('claim_disconnect_forfeit', {
      p_match_id: params.matchId,
      p_player_id: params.playerId,
      p_player_secret: params.playerSecret,
    });
    if (!error) return;
    if (!isSupabaseSchemaMissingError(error)) throw new Error(mapTournamentError(error));
    detectedUnmigrated = true;
  }

  const store = readLocalStore();
  const entry = findLocalByMatchId(store, params.matchId);
  if (!entry) throw new Error(mapTournamentError('MATCH_NOT_FOUND'));
  try {
    store.byCode[entry.code] = LocalTournamentEngine.claimDisconnectForfeit(
      entry.snapshot,
      params.matchId,
      params.playerId
    );
    writeLocalStore(store);
    broadcastLocalSync(params.roomCode);
  } catch (err) {
    throw new Error(mapTournamentError(err));
  }
}

export interface TournamentSyncSubscription {
  notifyUpdated: () => Promise<void>;
  unsubscribe: () => void;
}

export function subscribeToTournamentSync(
  roomCode: string,
  backendMode: TournamentBackendMode,
  onSyncNeeded: () => void,
  onConnectionChange: (status: 'connected' | 'reconnecting' | 'disconnected') => void
): TournamentSyncSubscription {
  const normalized = roomCode.trim().toUpperCase();

  if (backendMode === 'supabase') {
    const client = getSupabaseClient();
    if (client) {
      const channel: RealtimeChannel = client.channel(`tournament-sync-${normalized}`, {
        config: { broadcast: { self: false } },
      });

      channel.on('broadcast', { event: 'tournament-updated' }, () => {
        onSyncNeeded();
      });

      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          onConnectionChange('connected');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          onConnectionChange('reconnecting');
        } else if (status === 'CLOSED') {
          onConnectionChange('disconnected');
        }
      });

      return {
        async notifyUpdated() {
          try {
            await channel.send({
              type: 'broadcast',
              event: 'tournament-updated',
              payload: { ts: Date.now() },
            });
          } catch {
            // Non-fatal: periodic polling / RPC ensures convergence
          }
        },
        unsubscribe() {
          client.removeChannel(channel);
        },
      };
    }
  }

  onConnectionChange('connected');

  const bc =
    typeof window !== 'undefined' && 'BroadcastChannel' in window
      ? new BroadcastChannel(LOCAL_BC_CHANNEL)
      : null;

  if (bc) {
    bc.onmessage = (e: MessageEvent) => {
      if (e.data?.roomCode === normalized) {
        onSyncNeeded();
      }
    };
  }

  const handleStorage = (e: StorageEvent) => {
    if (e.key === LOCAL_STORE_KEY) {
      onSyncNeeded();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }

  return {
    async notifyUpdated() {
      broadcastLocalSync(normalized);
    },
    unsubscribe() {
      if (bc) bc.close();
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', handleStorage);
      }
    },
  };
}
