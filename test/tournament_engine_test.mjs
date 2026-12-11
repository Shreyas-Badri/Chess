import {
  LocalTournamentEngine,
  createUuid,
} from '../src/tournament/engine/tournamentEngine.ts';
import { generateSwissRoundPairings } from '../src/tournament/engine/pairing.ts';
import { computeSwissStandings } from '../src/tournament/engine/standings.ts';
import {
  DEFAULT_TOURNAMENT_TIME_CONTROL,
  TOURNAMENT_TIME_CONTROLS,
} from '../src/tournament/types.ts';

function assert(condition, message) {
  if (!condition) {
    console.error(`❌ FAILED: ${message}`);
    process.exit(1);
  }
  console.log(`✅ PASSED: ${message}`);
}

function assertThrows(fn, expectedSubstring, message) {
  let threw = false;
  try {
    fn();
  } catch (err) {
    threw = true;
    const msg = err instanceof Error ? err.message : String(err);
    assert(
      msg.includes(expectedSubstring),
      `${message} (error "${msg}" includes "${expectedSubstring}")`
    );
  }
  if (!threw) {
    console.error(`❌ FAILED: Expected "${message}" to throw "${expectedSubstring}"`);
    process.exit(1);
  }
}

function createLobbyWithPlayers(count, tc = DEFAULT_TOURNAMENT_TIME_CONTROL) {
  const hostId = createUuid();
  let snap = LocalTournamentEngine.createTournament({
    name: `Swiss ${count}P Test`,
    hostId,
    hostName: 'Player 1',
    participantLimit: 12,
    timeControl: tc,
    nowIso: '2026-12-10T10:00:00.000Z',
  });

  const playerIds = [hostId];
  for (let i = 2; i <= count; i++) {
    const pid = createUuid();
    playerIds.push(pid);
    snap = LocalTournamentEngine.joinTournament(snap, {
      playerId: pid,
      displayName: `Player ${i}`,
      nowIso: '2026-12-10T10:00:05.000Z',
    }).snapshot;
  }

  return { snap, hostId, playerIds };
}

console.log('====================================================');
console.log('     CHESS TOURNAMENT ENGINE & SWISS SUITE          ');
console.log('====================================================\n');

// ------------------------------------------------------------------
// 1. Lobby Rules, Participant Limits, Host Permissions, Spectators
// ------------------------------------------------------------------
console.log('--- 1. Lobby Validation & Access Control ---');
{
  const { snap, hostId, playerIds } = createLobbyWithPlayers(3);
  assert(snap.tournament.status === 'waiting_room', '3 players -> Waiting Room');
  assertThrows(
    () => LocalTournamentEngine.startTournament(snap, hostId),
    'MINIMUM_4_PLAYERS_REQUIRED',
    'Cannot start tournament with fewer than 4 players'
  );

  // Add 4th player -> Ready to Start
  const p4 = createUuid();
  let s4 = LocalTournamentEngine.joinTournament(snap, {
    playerId: p4,
    displayName: 'Player 4',
  }).snapshot;
  assert(s4.tournament.status === 'ready_to_start', '4 players -> Ready to Start');

  // Non-host cannot start
  assertThrows(
    () => LocalTournamentEngine.startTournament(s4, playerIds[1]),
    'ONLY_HOST_CAN_START',
    'Only host can start tournament'
  );

  // Duplicate name blocked
  assertThrows(
    () =>
      LocalTournamentEngine.joinTournament(s4, {
        playerId: createUuid(),
        displayName: 'player 4',
      }),
    'DUPLICATE_DISPLAY_NAME',
    'Duplicate display name rejected in lobby'
  );

  // Rejoining same player restores participant cleanly
  const rejoinRes = LocalTournamentEngine.joinTournament(s4, {
    playerId: p4,
    displayName: 'Player 4',
  });
  assert(rejoinRes.rejoined && rejoinRes.role === 'participant', 'Existing participant rejoins seamlessly');

  // Start tournament and verify late arrival participant blocked & spectator allowed
  const started = LocalTournamentEngine.startTournament(s4, hostId);
  assertThrows(
    () =>
      LocalTournamentEngine.joinTournament(started, {
        playerId: createUuid(),
        displayName: 'Latecomer',
      }),
    'TOURNAMENT_ALREADY_STARTED',
    'Cannot join as participant after tournament started'
  );

  const spec = LocalTournamentEngine.joinTournament(started, {
    playerId: createUuid(),
    displayName: 'Spectator',
    asSpectator: true,
  });
  assert(spec.role === 'spectator', 'Latecomer can enter safely as spectator');
}

// ------------------------------------------------------------------
// 2. All Participant Counts (4 to 12): Pairings, Byes, Rematches, Final
// ------------------------------------------------------------------
console.log('\n--- 2. Full Tournament Simulations for Counts 4..12 ---');
for (let n = 4; n <= 12; n++) {
  for (const scenario of ['decisive', 'mixed', 'all_draws']) {
    const { snap: lobby, hostId, playerIds } = createLobbyWithPlayers(n);
    let snap = LocalTournamentEngine.startTournament(lobby, hostId, {
      seedOrder: playerIds,
      nowIso: '2026-12-10T10:01:00.000Z',
    });

    const expectedRounds = n >= 9 ? 4 : 3;
    assert(
      snap.tournament.totalRounds === expectedRounds,
      `${n} players (${scenario}): totalRounds === ${expectedRounds}`
    );

    const seenPairs = new Set();
    let roundCounter = 0;

    while (snap.tournament.phase === 'swiss') {
      roundCounter++;
      const currentRound = snap.rounds[snap.rounds.length - 1];
      const roundMatches = snap.matches.filter((m) => m.roundId === currentRound.id);
      const roundBye = snap.byes.find((b) => b.roundId === currentRound.id);

      // Verify exact match and bye count
      if (n % 2 === 1) {
        assert(
          roundMatches.length === (n - 1) / 2 && Boolean(roundBye),
          `${n}P R${currentRound.roundNumber} (${scenario}): ${(n - 1) / 2} matches + 1 bye`
        );
      } else {
        assert(
          roundMatches.length === n / 2 && !roundBye,
          `${n}P R${currentRound.roundNumber} (${scenario}): ${n / 2} matches + 0 byes`
        );
      }

      // Every active player appears exactly once
      const assigned = new Set();
      for (const m of roundMatches) {
        assert(m.whitePlayerId !== m.blackPlayerId, `${n}P R${currentRound.roundNumber}: no self-pair`);
        assert(!assigned.has(m.whitePlayerId) && !assigned.has(m.blackPlayerId), `${n}P R${currentRound.roundNumber}: unique assignment`);
        assigned.add(m.whitePlayerId);
        assigned.add(m.blackPlayerId);

        const pairKey =
          m.whitePlayerId < m.blackPlayerId
            ? `${m.whitePlayerId}:${m.blackPlayerId}`
            : `${m.blackPlayerId}:${m.whitePlayerId}`;
        assert(!seenPairs.has(pairKey), `${n}P R${currentRound.roundNumber}: zero rematches`);
        seenPairs.add(pairKey);
      }
      if (roundBye) {
        assert(!assigned.has(roundBye.playerId), `${n}P R${currentRound.roundNumber}: bye recipient not also paired`);
        assigned.add(roundBye.playerId);
      }
      assert(assigned.size === n, `${n}P R${currentRound.roundNumber}: all ${n} players accounted for`);

      // Determinism check for Round 2+
      if (currentRound.roundNumber >= 2) {
        const active = snap.players.filter((p) => p.status === 'active');
        const prior = snap.matches.filter(
          (m) => m.matchType === 'swiss' && m.roundId !== currentRound.id
        );
        const priorRounds = snap.rounds.filter((r) => r.id !== currentRound.id);
        const priorByes = snap.byes.filter((b) => b.roundId !== currentRound.id);
        const priorStandings = computeSwissStandings(active, prior, priorByes);
        const pA = generateSwissRoundPairings(currentRound.roundNumber, active, priorStandings, prior, priorRounds);
        const pB = generateSwissRoundPairings(currentRound.roundNumber, active, priorStandings, prior, priorRounds);
        assert(
          JSON.stringify(pA) === JSON.stringify(pB),
          `${n}P R${currentRound.roundNumber}: pairing algorithm is 100% deterministic`
        );
      }

      // Resolve matches in current round; verify round does NOT advance until last match completes
      for (let idx = 0; idx < roundMatches.length; idx++) {
        const m = roundMatches[idx];
        const prevRoundCount = snap.rounds.length;
        if (scenario === 'all_draws') {
          snap = LocalTournamentEngine.offerDraw(snap, m.id, m.whitePlayerId);
          snap = LocalTournamentEngine.respondDraw(snap, m.id, m.blackPlayerId, true);
        } else if (scenario === 'mixed' && idx % 3 === 1) {
          snap = LocalTournamentEngine.offerDraw(snap, m.id, m.whitePlayerId);
          snap = LocalTournamentEngine.respondDraw(snap, m.id, m.blackPlayerId, true);
        } else {
          // Resign alternating sides based on board index
          const loser = idx % 2 === 0 ? m.blackPlayerId : m.whitePlayerId;
          snap = LocalTournamentEngine.resignMatch(snap, m.id, loser);
        }

        if (idx < roundMatches.length - 1) {
          assert(
            snap.rounds.length === prevRoundCount,
            `${n}P R${currentRound.roundNumber}: round locked while matches remain`
          );
        }
      }
    }

    assert(roundCounter === expectedRounds, `${n}P (${scenario}): played all ${expectedRounds} Swiss rounds`);

    // Verify odd-bye fairness
    const byeCounts = snap.players.map((p) => p.byeCount);
    const maxBye = Math.max(...byeCounts);
    const minBye = Math.min(...byeCounts);
    assert(maxBye - minBye <= 1, `${n}P (${scenario}): fair bye distribution (spread ${maxBye - minBye})`);

    // Play out any Playoff + Championship Final matches cleanly
    let safety = 0;
    while (snap.tournament.status !== 'completed' && safety < 30) {
      safety++;
      const activeMatches = snap.matches.filter((m) => m.status === 'in_progress');
      assert(activeMatches.length > 0, `${n}P (${scenario}): active match present while ${snap.tournament.status}`);
      for (const am of activeMatches) {
        snap = LocalTournamentEngine.resignMatch(snap, am.id, am.blackPlayerId);
      }
    }

    assert(snap.tournament.status === 'completed', `${n}P (${scenario}): tournament completed`);
    assert(
      Boolean(snap.tournament.championPlayerId) && Boolean(snap.tournament.runnerUpPlayerId),
      `${n}P (${scenario}): champion and runner-up crowned`
    );

    const ranks = snap.players.map((p) => p.finalRank).sort((a, b) => a - b);
    const expectedRanks = Array.from({ length: n }, (_, i) => i + 1);
    assert(
      JSON.stringify(ranks) === JSON.stringify(expectedRanks),
      `${n}P (${scenario}): all ${n} participants assigned ranks 1..${n}`
    );

    // Color balance verification across Swiss rounds
    for (const st of snap.standings) {
      assert(
        Math.abs(st.colorBalance) <= 2,
        `${n}P (${scenario}) ${st.displayName}: color balance |${st.colorBalance}| <= 2 (W:${st.whiteGames} B:${st.blackGames})`
      );
    }
  }
}

// ------------------------------------------------------------------
// 3. Real Chess Game, Scoring, Buchholz, Duplicate Prevention
// ------------------------------------------------------------------
console.log('\n--- 3. Chess Rules, Scoring, Buchholz & Duplicate Result Protection ---');
{
  const { snap: lobby, hostId } = createLobbyWithPlayers(4);
  let snap = LocalTournamentEngine.startTournament(lobby, hostId, {
    nowIso: '2026-12-10T12:00:00.000Z',
  });

  const m1 = snap.matches[0];
  const m2 = snap.matches[1];

  // Play Scholar's Mate on Board 1 with clock timestamps
  const scholarMoves = [
    { pid: m1.whitePlayerId, from: 'e2', to: 'e4', t: '2026-12-10T12:00:05.000Z' },
    { pid: m1.blackPlayerId, from: 'e7', to: 'e5', t: '2026-12-10T12:00:10.000Z' },
    { pid: m1.whitePlayerId, from: 'f1', to: 'c4', t: '2026-12-10T12:00:15.000Z' },
    { pid: m1.blackPlayerId, from: 'b8', to: 'c6', t: '2026-12-10T12:00:20.000Z' },
    { pid: m1.whitePlayerId, from: 'd1', to: 'h5', t: '2026-12-10T12:00:25.000Z' },
    { pid: m1.blackPlayerId, from: 'g8', to: 'f6', t: '2026-12-10T12:00:30.000Z' },
    { pid: m1.whitePlayerId, from: 'h5', to: 'f7', t: '2026-12-10T12:00:35.000Z' },
  ];

  for (let i = 0; i < scholarMoves.length; i++) {
    const mv = scholarMoves[i];
    snap = LocalTournamentEngine.submitMove(snap, {
      matchId: m1.id,
      playerId: mv.pid,
      ply: i + 1,
      from: mv.from,
      to: mv.to,
      nowIso: mv.t,
    });
  }

  const updatedM1 = snap.matches.find((m) => m.id === m1.id);
  assert(updatedM1.status === 'completed' && updatedM1.result === 'white' && updatedM1.resultReason === 'checkmate', 'Scholar\'s Mate recorded as White checkmate win');
  assert(updatedM1.gameState.moves.length === 7, 'All 7 moves persisted for Game Review');

  // Verify duplicate move / duplicate resignation cannot alter completed match
  assertThrows(
    () =>
      LocalTournamentEngine.submitMove(snap, {
        matchId: m1.id,
        playerId: m1.blackPlayerId,
        ply: 8,
        from: 'a7',
        to: 'a6',
      }),
    'MATCH_ALREADY_COMPLETED',
    'Completed match rejects further moves'
  );

  // Verify Round 2 has NOT unlocked yet because Board 2 is still running
  assert(snap.rounds.length === 1 && snap.tournament.currentRound === 1, 'Round 2 remains locked while Board 2 is active');

  // Finish Board 2 as Draw by Agreement
  snap = LocalTournamentEngine.offerDraw(snap, m2.id, m2.whitePlayerId);
  assertThrows(
    () => LocalTournamentEngine.respondDraw(snap, m2.id, m2.whitePlayerId, true),
    'NO_INCOMING_DRAW_OFFER',
    'Player cannot accept their own draw offer'
  );
  snap = LocalTournamentEngine.respondDraw(snap, m2.id, m2.blackPlayerId, true);

  // Verify Round 2 unlocked automatically
  assert(snap.rounds.length === 2 && snap.tournament.currentRound === 2, 'Round 2 generated once all Round 1 matches resolved');

  // Verify standings points: m1 white=1, m1 black=0, m2 white=0.5, m2 black=0.5
  const stMap = new Map(snap.standings.map((s) => [s.playerId, s]));
  assert(stMap.get(m1.whitePlayerId).points === 1, 'Win = 1 point');
  assert(stMap.get(m1.blackPlayerId).points === 0, 'Loss = 0 points');
  assert(stMap.get(m2.whitePlayerId).points === 0.5 && stMap.get(m2.blackPlayerId).points === 0.5, 'Draw = 0.5 points each');
  assert(stMap.get(m1.whitePlayerId).buchholz === 0 && stMap.get(m1.blackPlayerId).buchholz === 1, 'Buchholz equals sum of opponents points');
}

// ------------------------------------------------------------------
// 4. Championship Final Drawn Game -> Reversed Colors Tiebreak + Clock & Disconnect Policy
// ------------------------------------------------------------------
console.log('\n--- 4. Championship Final Draw Tiebreak, Authoritative Clocks & Disconnect Grace ---');
{
  const tc3m = TOURNAMENT_TIME_CONTROLS.find((t) => t.id === '3m'); // 3 min + 0s
  const { snap: lobby, hostId } = createLobbyWithPlayers(4, tc3m);
  let snap = LocalTournamentEngine.startTournament(lobby, hostId, {
    nowIso: '2026-12-10T14:00:00.000Z',
  });

  // Resolve Swiss cleanly: P1 wins 3, P2 wins 2, P3 wins 1, P4 wins 0
  while (snap.tournament.phase === 'swiss') {
    const activeMatches = snap.matches.filter((m) => m.status === 'in_progress');
    for (const m of activeMatches) {
      // Lower seed name number wins
      const wName = snap.players.find((p) => p.playerId === m.whitePlayerId).displayName;
      const bName = snap.players.find((p) => p.playerId === m.blackPlayerId).displayName;
      const wNum = parseInt(wName.split(' ')[1], 10);
      const bNum = parseInt(bName.split(' ')[1], 10);
      const loser = wNum < bNum ? m.blackPlayerId : m.whitePlayerId;
      snap = LocalTournamentEngine.resignMatch(snap, m.id, loser, '2026-12-10T14:05:00.000Z');
    }
  }

  assert(snap.tournament.phase === 'final' && snap.tournament.status === 'final_in_progress', 'Entered Championship Final cleanly');
  const final1 = snap.matches.find((m) => m.matchType === 'final' && m.tiebreakAttempt === 1);
  assert(Boolean(final1), 'Final Game 1 created');

  // Test premature timeout claim rejected
  assertThrows(
    () =>
      LocalTournamentEngine.claimTimeout(
        snap,
        final1.id,
        final1.blackPlayerId,
        '2026-12-10T14:06:00.000Z'
      ),
    'CLOCK_NOT_EXPIRED',
    'Early timeout claim rejected by authoritative clock'
  );

  // Test premature disconnect forfeit rejected (only 30s elapsed)
  snap = LocalTournamentEngine.updateHeartbeat(snap, final1.whitePlayerId, '2026-12-10T14:05:00.000Z');
  assertThrows(
    () =>
      LocalTournamentEngine.claimDisconnectForfeit(
        snap,
        final1.id,
        final1.blackPlayerId,
        '2026-12-10T14:05:30.000Z'
      ),
    'GRACE_PERIOD_NOT_ELAPSED',
    'Disconnect forfeit blocked within 60s grace period'
  );

  // Draw Final Game 1 -> triggers Final Tiebreak Game 2 with reversed colors
  snap = LocalTournamentEngine.offerDraw(snap, final1.id, final1.whitePlayerId, '2026-12-10T14:05:40.000Z');
  snap = LocalTournamentEngine.respondDraw(snap, final1.id, final1.blackPlayerId, true, '2026-12-10T14:05:45.000Z');

  assert(snap.tournament.status === 'final_in_progress', 'Tournament stays Final in Progress after drawn Final');
  const final2 = snap.matches.find((m) => m.matchType === 'final' && m.tiebreakAttempt === 2);
  assert(
    Boolean(final2) &&
      final2.whitePlayerId === final1.blackPlayerId &&
      final2.blackPlayerId === final1.whitePlayerId,
    'Drawn Final automatically creates tiebreak rematch with reversed colors'
  );

  // Resolve Final Game 2 via authoritative timeout after 181 seconds
  snap = LocalTournamentEngine.claimTimeout(
    snap,
    final2.id,
    final2.blackPlayerId,
    '2026-12-10T14:08:50.000Z'
  );
  assert(snap.tournament.status === 'completed', 'Tournament completes after decisive Final tiebreak');
  assert(snap.tournament.championPlayerId === final2.blackPlayerId, 'Final tiebreak winner crowned Champion');
}

// ------------------------------------------------------------------
// 5. Disconnect Forfeit & Host Independence
// ------------------------------------------------------------------
console.log('\n--- 5. Disconnect Grace Forfeit & Host Disconnection Independence ---');
{
  const { snap: lobby, hostId } = createLobbyWithPlayers(4);
  let snap = LocalTournamentEngine.startTournament(lobby, hostId, {
    nowIso: '2026-12-10T15:00:00.000Z',
  });

  // Simulate host going offline (lastSeenAt stays at 15:00:00 while match progresses at 15:02:00)
  const hostMatch = snap.matches.find(
    (m) => m.whitePlayerId === hostId || m.blackPlayerId === hostId
  );
  const hostOpp =
    hostMatch.whitePlayerId === hostId ? hostMatch.blackPlayerId : hostMatch.whitePlayerId;
  const otherMatch = snap.matches.find((m) => m.id !== hostMatch.id);

  snap = LocalTournamentEngine.claimDisconnectForfeit(
    snap,
    hostMatch.id,
    hostOpp,
    '2026-12-10T15:01:05.000Z'
  );
  snap = LocalTournamentEngine.resignMatch(
    snap,
    otherMatch.id,
    otherMatch.blackPlayerId,
    '2026-12-10T15:01:10.000Z'
  );

  assert(
    snap.tournament.currentRound === 2 && snap.rounds.length === 2,
    'Tournament automatically advances to Round 2 even when host disconnected'
  );
}

// ------------------------------------------------------------------
// 6. Threefold Repetition, Duplicate Resign Idempotency & 2-Way Playoff Trigger
// ------------------------------------------------------------------
console.log('\n--- 6. Threefold Repetition, Idempotency & Explicit 2-Way Playoff ---');
{
  const { snap: lobby, hostId } = createLobbyWithPlayers(5);
  let snap = LocalTournamentEngine.startTournament(lobby, hostId, {
    nowIso: '2026-12-10T16:00:00.000Z',
  });

  // Play threefold repetition on Board 1 (Nf3 Nf6 Ng1 Ng8 x2 -> 3rd occurrence!)
  const m1 = snap.matches[0];
  const repMoves = [
    { pid: m1.whitePlayerId, from: 'g1', to: 'f3' },
    { pid: m1.blackPlayerId, from: 'g8', to: 'f6' },
    { pid: m1.whitePlayerId, from: 'f3', to: 'g1' },
    { pid: m1.blackPlayerId, from: 'f6', to: 'g8' },
    { pid: m1.whitePlayerId, from: 'g1', to: 'f3' },
    { pid: m1.blackPlayerId, from: 'g8', to: 'f6' },
    { pid: m1.whitePlayerId, from: 'f3', to: 'g1' },
    { pid: m1.blackPlayerId, from: 'f6', to: 'g8' },
  ];
  for (let i = 0; i < repMoves.length; i++) {
    snap = LocalTournamentEngine.submitMove(snap, {
      matchId: m1.id,
      playerId: repMoves[i].pid,
      ply: i + 1,
      from: repMoves[i].from,
      to: repMoves[i].to,
      nowIso: '2026-12-10T16:00:10.000Z',
    });
  }
  const repMatch = snap.matches.find((m) => m.id === m1.id);
  assert(
    repMatch.status === 'completed' &&
      repMatch.result === 'draw' &&
      repMatch.resultReason === 'threefold_repetition',
    'Threefold repetition automatically detected and scored as draw'
  );

  // Idempotent duplicate resign on already completed match does not alter standings or round count
  const prevStandings = JSON.stringify(snap.standings);
  const prevRounds = snap.rounds.length;
  snap = LocalTournamentEngine.resignMatch(snap, m1.id, m1.whitePlayerId);
  assert(
    JSON.stringify(snap.standings) === prevStandings && snap.rounds.length === prevRounds,
    'Duplicate resign on completed match is a safe no-op'
  );

  // Verify 5-player Swiss draws all remaining matches cleanly
  while (snap.tournament.phase === 'swiss') {
    const active = snap.matches.filter((m) => m.status === 'in_progress');
    for (const m of active) {
      snap = LocalTournamentEngine.offerDraw(snap, m.id, m.whitePlayerId);
      snap = LocalTournamentEngine.respondDraw(snap, m.id, m.blackPlayerId, true);
    }
  }
  // In 5P all-draws: 3 players received a bye (2.0 pts) and 2 players didn't (1.5 pts),
  // Wait: let's verify standings sum of points across all 5 players!
  const totalPts = snap.standings.reduce((acc, s) => acc + s.points, 0);
  // 3 rounds * (2 matches * 1pt + 1 bye * 1pt) = 9.0 pts total!
  assert(totalPts === 9, `Total Swiss points across 5P 3R === 9.0 (got ${totalPts})`);
}

// ------------------------------------------------------------------
// 7. Unlimited Time Control Mode in Tournament
// ------------------------------------------------------------------
console.log('\n--- 7. Unlimited Time Control Mode ---');
{
  const tcUnlimited = TOURNAMENT_TIME_CONTROLS.find((t) => t.id === 'unlimited');
  assert(Boolean(tcUnlimited && tcUnlimited.isUnlimited && tcUnlimited.initialSeconds === 0), 'Unlimited time control preset exists');
  const { snap: lobby, hostId } = createLobbyWithPlayers(4, tcUnlimited);
  let snap = LocalTournamentEngine.startTournament(lobby, hostId, {
    nowIso: '2026-12-11T10:00:00.000Z',
  });
  const m1 = snap.matches[0];
  // Move made 2 hours later should succeed without triggering timeout in Unlimited mode
  snap = LocalTournamentEngine.submitMove(snap, {
    matchId: m1.id,
    playerId: m1.whitePlayerId,
    ply: 1,
    from: 'e2',
    to: 'e4',
    nowIso: '2026-12-11T12:00:00.000Z',
  });
  const updated = snap.matches.find((m) => m.id === m1.id);
  assert(updated.status === 'in_progress' && updated.gameState.ply === 1, 'Unlimited mode allows moves without timeout even after hours');
  assertThrows(
    () => LocalTournamentEngine.claimTimeout(snap, m1.id, m1.whitePlayerId, '2026-12-11T12:05:00.000Z'),
    'UNLIMITED_TIME_CONTROL',
    'Timeout claim rejected in Unlimited mode'
  );
}

console.log('\n====================================================');
console.log('   ALL CHESS TOURNAMENT ENGINE TESTS PASSED! 🎉     ');
console.log('====================================================\n');
