import { useState, useEffect, useCallback, useRef } from 'react';
import type { Square } from 'chess.js';
import type { TournamentSnapshot, TournamentTimeControl } from '../types';
import {
  cancelTournament,
  claimDisconnectForfeit,
  claimTournamentTimeout,
  createTournament,
  getActiveTournamentSession,
  getOrCreateTournamentIdentity,
  getResolvedBackendMode,
  getSavedRoomProfile,
  getTournamentState,
  joinTournament,
  leaveTournament,
  mapTournamentError,
  offerTournamentDraw,
  resignTournamentMatch,
  respondTournamentDraw,
  saveActiveTournamentSession,
  saveTournamentDisplayName,
  setPlayerReady,
  setTabTournamentIdentity,
  startTournament,
  submitTournamentMove,
  subscribeToTournamentSync,
  updatePlayerHeartbeat,
  type TournamentBackendMode,
  type TournamentSyncSubscription,
} from '../services/tournamentService';

function syncTournamentUrlParam(roomCode: string | null) {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (roomCode) {
    url.searchParams.set('tournament', roomCode);
  } else {
    url.searchParams.delete('tournament');
  }
  window.history.replaceState({}, '', url.toString());
}

export function useTournament() {
  const [identity, setIdentity] = useState(() => getOrCreateTournamentIdentity());
  const [snapshot, setSnapshot] = useState<TournamentSnapshot | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const fromUrl = new URLSearchParams(window.location.search).get('tournament');
      if (fromUrl) return fromUrl.trim().toUpperCase();
    }
    return getActiveTournamentSession()?.roomCode ?? null;
  });
  const [role, setRole] = useState<'participant' | 'spectator'>(() => {
    return getActiveTournamentSession()?.role ?? 'participant';
  });
  const [backendMode, setBackendMode] = useState<TournamentBackendMode>(() =>
    getResolvedBackendMode()
  );
  const [realtimeStatus, setRealtimeStatus] = useState<
    'connected' | 'reconnecting' | 'disconnected'
  >('connected');
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [actionBusy, setActionBusy] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const syncSubRef = useRef<TournamentSyncSubscription | null>(null);
  const timeoutClaimedMatchRef = useRef<string | null>(null);

  const updateDisplayName = useCallback((name: string) => {
    const updated = saveTournamentDisplayName(name);
    setIdentity(updated);
    return updated;
  }, []);

  const refreshState = useCallback(
    async (targetCode?: string, silent = false) => {
      const codeToFetch = (targetCode ?? roomCode)?.trim().toUpperCase();
      if (!codeToFetch) return null;

      if (!silent) setLoading(true);
      try {
        const res = await getTournamentState({
          roomCode: codeToFetch,
          playerId: identity.playerId,
          playerSecret: identity.playerSecret,
        });
        setBackendMode(res.backendMode);

        if (!res.snapshot) {
          setSnapshot(null);
          if (!silent) {
            setErrorMessage('Tournament not found or no longer available.');
          }
          return null;
        }

        const serverMs = Date.parse(res.snapshot.serverNow);
        if (Number.isFinite(serverMs)) {
          setServerClockOffsetMs(serverMs - Date.now());
        }

        setSnapshot(res.snapshot);
        setErrorMessage(null);
        return res.snapshot;
      } catch (err) {
        if (!silent) {
          setErrorMessage(mapTournamentError(err));
        }
        return null;
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [roomCode, identity.playerId, identity.playerSecret]
  );

  // Initial load on mount / roomCode change (handles browser refresh recovery)
  useEffect(() => {
    if (!roomCode) return;
    refreshState(roomCode, false);
  }, [roomCode, refreshState]);

  // Realtime subscription + 6s resilience poll + 10s heartbeat
  useEffect(() => {
    if (!roomCode || !snapshot) return;

    const sub = subscribeToTournamentSync(
      roomCode,
      backendMode,
      () => {
        refreshState(roomCode, true);
      },
      (status) => {
        setRealtimeStatus(status);
      }
    );
    syncSubRef.current = sub;

    const isDone =
      snapshot.tournament.status === 'completed' ||
      snapshot.tournament.status === 'cancelled';

    const pollInterval = isDone
      ? null
      : setInterval(() => {
          refreshState(roomCode, true);
        }, 5000);

    const heartbeatInterval =
      isDone || role !== 'participant' || !snapshot.isParticipant
        ? null
        : setInterval(() => {
            updatePlayerHeartbeat({
              tournamentId: snapshot.tournament.id,
              roomCode,
              playerId: identity.playerId,
              playerSecret: identity.playerSecret,
            });
          }, 10000);

    return () => {
      sub.unsubscribe();
      syncSubRef.current = null;
      if (pollInterval) clearInterval(pollInterval);
      if (heartbeatInterval) clearInterval(heartbeatInterval);
    };
  }, [
    roomCode,
    snapshot?.tournament.id,
    snapshot?.tournament.status,
    snapshot?.isParticipant,
    backendMode,
    role,
    identity.playerId,
    identity.playerSecret,
    refreshState,
  ]);

  const notifyAndRefresh = useCallback(
    async (targetCode: string) => {
      await syncSubRef.current?.notifyUpdated();
      await refreshState(targetCode, true);
    },
    [refreshState]
  );

  const handleCreateTournament = useCallback(
    async (params: {
      name: string;
      displayName: string;
      participantLimit: number;
      timeControl: TournamentTimeControl;
    }) => {
      setErrorMessage(null);
      setActionBusy(true);
      try {
        const idObj = saveTournamentDisplayName(params.displayName);
        setIdentity(idObj);
        const created = await createTournament({
          name: params.name,
          hostId: idObj.playerId,
          hostName: idObj.displayName,
          playerSecret: idObj.playerSecret,
          participantLimit: params.participantLimit,
          timeControl: params.timeControl,
        });
        setBackendMode(created.backendMode);
        setRole('participant');
        saveActiveTournamentSession({ roomCode: created.roomCode, role: 'participant' });
        syncTournamentUrlParam(created.roomCode);
        setRoomCode(created.roomCode);
        await refreshState(created.roomCode, false);
        return created.roomCode;
      } catch (err) {
        setErrorMessage(mapTournamentError(err));
        return null;
      } finally {
        setActionBusy(false);
      }
    },
    [refreshState]
  );

  const handleJoinTournament = useCallback(
    async (params: {
      roomCode: string;
      displayName: string;
      asSpectator?: boolean;
    }) => {
      setErrorMessage(null);
      setActionBusy(true);
      try {
        let activeId = saveTournamentDisplayName(params.displayName);
        setIdentity(activeId);
        let joined;
        try {
          joined = await joinTournament({
            roomCode: params.roomCode,
            playerId: activeId.playerId,
            displayName: activeId.displayName,
            playerSecret: activeId.playerSecret,
            asSpectator: params.asSpectator,
          });
        } catch (firstErr) {
          const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
          const saved = !params.asSpectator
            ? getSavedRoomProfile(params.roomCode, params.displayName)
            : null;
          if (saved && msg.includes('already started')) {
            activeId = {
              playerId: saved.playerId,
              playerSecret: saved.playerSecret,
              displayName: params.displayName.trim(),
            };
            setTabTournamentIdentity(activeId);
            setIdentity(activeId);
            joined = await joinTournament({
              roomCode: params.roomCode,
              playerId: activeId.playerId,
              displayName: activeId.displayName,
              playerSecret: activeId.playerSecret,
              asSpectator: false,
            });
          } else {
            throw firstErr;
          }
        }
        setBackendMode(joined.backendMode);
        setRole(joined.role);
        saveActiveTournamentSession({ roomCode: joined.roomCode, role: joined.role });
        syncTournamentUrlParam(joined.roomCode);
        setRoomCode(joined.roomCode);
        await notifyAndRefresh(joined.roomCode);
        return joined;
      } catch (err) {
        setErrorMessage(mapTournamentError(err));
        throw err;
      } finally {
        setActionBusy(false);
      }
    },
    [notifyAndRefresh]
  );

  const handleToggleReady = useCallback(
    async (nextReady: boolean) => {
      if (!snapshot || !roomCode) return;
      setActionBusy(true);
      setErrorMessage(null);
      try {
        await setPlayerReady({
          tournamentId: snapshot.tournament.id,
          roomCode,
          playerId: identity.playerId,
          playerSecret: identity.playerSecret,
          ready: nextReady,
        });
        await notifyAndRefresh(roomCode);
      } catch (err) {
        setErrorMessage(mapTournamentError(err));
      } finally {
        setActionBusy(false);
      }
    },
    [snapshot, roomCode, identity, notifyAndRefresh]
  );

  const handleStartTournament = useCallback(async () => {
    if (!snapshot || !roomCode) return;
    setActionBusy(true);
    setErrorMessage(null);
    try {
      await startTournament({
        tournamentId: snapshot.tournament.id,
        roomCode,
        hostId: identity.playerId,
        playerSecret: identity.playerSecret,
      });
      await notifyAndRefresh(roomCode);
    } catch (err) {
      setErrorMessage(mapTournamentError(err));
    } finally {
      setActionBusy(false);
    }
  }, [snapshot, roomCode, identity, notifyAndRefresh]);

  const handleLeaveTournament = useCallback(async () => {
    if (snapshot && roomCode && snapshot.tournament.phase === 'lobby' && role === 'participant') {
      try {
        await leaveTournament({
          tournamentId: snapshot.tournament.id,
          roomCode,
          playerId: identity.playerId,
          playerSecret: identity.playerSecret,
        });
        await syncSubRef.current?.notifyUpdated();
      } catch (err) {
        setErrorMessage(mapTournamentError(err));
        return false;
      }
    }
    saveActiveTournamentSession(null);
    syncTournamentUrlParam(null);
    setSnapshot(null);
    setRoomCode(null);
    setErrorMessage(null);
    return true;
  }, [snapshot, roomCode, role, identity]);

  const handleCancelTournament = useCallback(async () => {
    if (!snapshot || !roomCode) return;
    setActionBusy(true);
    setErrorMessage(null);
    try {
      await cancelTournament({
        tournamentId: snapshot.tournament.id,
        roomCode,
        hostId: identity.playerId,
        playerSecret: identity.playerSecret,
      });
      await notifyAndRefresh(roomCode);
    } catch (err) {
      setErrorMessage(mapTournamentError(err));
    } finally {
      setActionBusy(false);
    }
  }, [snapshot, roomCode, identity, notifyAndRefresh]);

  const handleSubmitMove = useCallback(
    async (params: {
      matchId: string;
      ply: number;
      from: Square;
      to: Square;
      promotion?: string;
      san: string;
      nextFen: string;
      claimResult: string | null;
      claimReason: string | null;
    }) => {
      if (!roomCode) return;
      setErrorMessage(null);
      try {
        await submitTournamentMove({
          ...params,
          roomCode,
          playerId: identity.playerId,
          playerSecret: identity.playerSecret,
        });
        await notifyAndRefresh(roomCode);
      } catch (err) {
        setErrorMessage(mapTournamentError(err));
        await refreshState(roomCode, true);
      }
    },
    [roomCode, identity, notifyAndRefresh, refreshState]
  );

  const handleResign = useCallback(
    async (matchId: string) => {
      if (!roomCode) return;
      setActionBusy(true);
      setErrorMessage(null);
      try {
        await resignTournamentMatch({
          matchId,
          roomCode,
          playerId: identity.playerId,
          playerSecret: identity.playerSecret,
        });
        await notifyAndRefresh(roomCode);
      } catch (err) {
        setErrorMessage(mapTournamentError(err));
      } finally {
        setActionBusy(false);
      }
    },
    [roomCode, identity, notifyAndRefresh]
  );

  const handleOfferDraw = useCallback(
    async (matchId: string) => {
      if (!roomCode) return;
      setErrorMessage(null);
      try {
        await offerTournamentDraw({
          matchId,
          roomCode,
          playerId: identity.playerId,
          playerSecret: identity.playerSecret,
        });
        await notifyAndRefresh(roomCode);
      } catch (err) {
        setErrorMessage(mapTournamentError(err));
      }
    },
    [roomCode, identity, notifyAndRefresh]
  );

  const handleRespondDraw = useCallback(
    async (matchId: string, accept: boolean) => {
      if (!roomCode) return;
      setErrorMessage(null);
      try {
        await respondTournamentDraw({
          matchId,
          roomCode,
          playerId: identity.playerId,
          playerSecret: identity.playerSecret,
          accept,
        });
        await notifyAndRefresh(roomCode);
      } catch (err) {
        setErrorMessage(mapTournamentError(err));
      }
    },
    [roomCode, identity, notifyAndRefresh]
  );

  const handleClaimTimeout = useCallback(
    async (matchId: string, insufficientMaterial: boolean) => {
      if (!roomCode) return;
      if (timeoutClaimedMatchRef.current === matchId) return;
      timeoutClaimedMatchRef.current = matchId;
      try {
        await claimTournamentTimeout({
          matchId,
          roomCode,
          playerId: identity.playerId,
          playerSecret: identity.playerSecret,
          insufficientMaterial,
        });
        await notifyAndRefresh(roomCode);
      } catch {
        timeoutClaimedMatchRef.current = null;
      }
    },
    [roomCode, identity, notifyAndRefresh]
  );

  const handleClaimDisconnectForfeit = useCallback(
    async (matchId: string) => {
      if (!roomCode) return;
      setActionBusy(true);
      setErrorMessage(null);
      try {
        await claimDisconnectForfeit({
          matchId,
          roomCode,
          playerId: identity.playerId,
          playerSecret: identity.playerSecret,
        });
        await notifyAndRefresh(roomCode);
      } catch (err) {
        setErrorMessage(mapTournamentError(err));
      } finally {
        setActionBusy(false);
      }
    },
    [roomCode, identity, notifyAndRefresh]
  );

  const exitToTournamentHome = useCallback(() => {
    saveActiveTournamentSession(null);
    syncTournamentUrlParam(null);
    setSnapshot(null);
    setRoomCode(null);
    setErrorMessage(null);
  }, []);

  return {
    identity,
    updateDisplayName,
    snapshot,
    roomCode,
    role,
    backendMode,
    realtimeStatus,
    serverClockOffsetMs,
    loading,
    actionBusy,
    errorMessage,
    clearError: () => setErrorMessage(null),
    refreshState,
    createTournament: handleCreateTournament,
    joinTournament: handleJoinTournament,
    toggleReady: handleToggleReady,
    startTournament: handleStartTournament,
    leaveTournament: handleLeaveTournament,
    cancelTournament: handleCancelTournament,
    submitMove: handleSubmitMove,
    resignMatch: handleResign,
    offerDraw: handleOfferDraw,
    respondDraw: handleRespondDraw,
    claimTimeout: handleClaimTimeout,
    claimDisconnectForfeit: handleClaimDisconnectForfeit,
    exitToTournamentHome,
  };
}
