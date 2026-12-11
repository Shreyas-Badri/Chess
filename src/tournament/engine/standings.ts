import type {
  TournamentBye,
  TournamentMatch,
  TournamentPlayer,
  TournamentStanding,
} from '../types.ts';

export interface QualificationResolution {
  needsPlayoff: boolean;
  finalists: [string, string] | null;
  lockedFinalist1: string | null;
  playoffContenders: string[];
  reason: string;
}

/**
 * Computes head-to-head points earned exclusively among members of `groupIds`
 * from completed Swiss matches. Returns null if not all pairs in `groupIds` played each other
 * (except for size 2 where having played the 1 mutual game suffices).
 */
export function computeGroupHeadToHead(
  groupIds: string[],
  completedSwissMatches: TournamentMatch[]
): Map<string, number> | null {
  if (groupIds.length < 2) return null;

  const idSet = new Set(groupIds);
  const scores = new Map<string, number>();
  const playedPairs = new Set<string>();

  for (const id of groupIds) scores.set(id, 0);

  for (const m of completedSwissMatches) {
    if (m.matchType !== 'swiss' || m.status !== 'completed' || !m.result) continue;
    if (!idSet.has(m.whitePlayerId) || !idSet.has(m.blackPlayerId)) continue;

    const pairKey =
      m.whitePlayerId < m.blackPlayerId
        ? `${m.whitePlayerId}:${m.blackPlayerId}`
        : `${m.blackPlayerId}:${m.whitePlayerId}`;
    playedPairs.add(pairKey);

    if (m.result === 'white') {
      scores.set(m.whitePlayerId, (scores.get(m.whitePlayerId) ?? 0) + 1);
    } else if (m.result === 'black') {
      scores.set(m.blackPlayerId, (scores.get(m.blackPlayerId) ?? 0) + 1);
    } else {
      scores.set(m.whitePlayerId, (scores.get(m.whitePlayerId) ?? 0) + 0.5);
      scores.set(m.blackPlayerId, (scores.get(m.blackPlayerId) ?? 0) + 0.5);
    }
  }

  const requiredPairs = (groupIds.length * (groupIds.length - 1)) / 2;
  if (playedPairs.size < requiredPairs) {
    return null;
  }

  return scores;
}

/**
 * Authoritative Swiss standings calculator (Points -> Buchholz -> Head-to-Head).
 * Playoff and Championship Final matches do NOT alter Swiss points or Buchholz.
 */
export function computeSwissStandings(
  players: TournamentPlayer[],
  matches: TournamentMatch[],
  byes: TournamentBye[]
): TournamentStanding[] {
  const activePlayers = players.filter((p) => p.status === 'active');
  const swissMatches = matches.filter((m) => m.matchType === 'swiss');
  const completedSwiss = swissMatches.filter((m) => m.status === 'completed');

  const statsMap = new Map<
    string,
    {
      points: number;
      matchesPlayed: number;
      wins: number;
      draws: number;
      losses: number;
      byes: number;
      whiteGames: number;
      blackGames: number;
      opponents: string[];
    }
  >();

  for (const p of activePlayers) {
    statsMap.set(p.playerId, {
      points: 0,
      matchesPlayed: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      byes: 0,
      whiteGames: 0,
      blackGames: 0,
      opponents: [],
    });
  }

  for (const m of swissMatches) {
    const w = statsMap.get(m.whitePlayerId);
    const b = statsMap.get(m.blackPlayerId);
    if (w) w.whiteGames++;
    if (b) b.blackGames++;

    if (m.status === 'completed' && m.result) {
      if (w) {
        w.matchesPlayed++;
        w.opponents.push(m.blackPlayerId);
        if (m.result === 'white') {
          w.wins++;
          w.points += 1;
        } else if (m.result === 'draw') {
          w.draws++;
          w.points += 0.5;
        } else {
          w.losses++;
        }
      }
      if (b) {
        b.matchesPlayed++;
        b.opponents.push(m.whitePlayerId);
        if (m.result === 'black') {
          b.wins++;
          b.points += 1;
        } else if (m.result === 'draw') {
          b.draws++;
          b.points += 0.5;
        } else {
          b.losses++;
        }
      }
    }
  }

  for (const bye of byes) {
    const p = statsMap.get(bye.playerId);
    if (p) {
      p.byes += 1;
      p.points += bye.pointsAwarded;
    }
  }

  const standings: TournamentStanding[] = activePlayers.map((p) => {
    const st = statsMap.get(p.playerId)!;
    const buchholz = st.opponents.reduce(
      (sum, oppId) => sum + (statsMap.get(oppId)?.points ?? 0),
      0
    );

    return {
      playerId: p.playerId,
      displayName: p.displayName,
      points: Math.round(st.points * 10) / 10,
      matchesPlayed: st.matchesPlayed,
      wins: st.wins,
      draws: st.draws,
      losses: st.losses,
      byes: st.byes,
      buchholz: Math.round(buchholz * 10) / 10,
      whiteGames: st.whiteGames,
      blackGames: st.blackGames,
      colorBalance: st.whiteGames - st.blackGames,
      rank: 1,
      finalRank: p.finalRank,
    };
  });

  // Group identical (points, buchholz) for Head-to-Head resolution
  const h2hScores = new Map<string, number>();
  const tieGroups = new Map<string, string[]>();
  for (const s of standings) {
    const key = `${s.points.toFixed(1)}|${s.buchholz.toFixed(1)}`;
    const arr = tieGroups.get(key) ?? [];
    arr.push(s.playerId);
    tieGroups.set(key, arr);
  }
  for (const group of tieGroups.values()) {
    if (group.length >= 2) {
      const groupH2H = computeGroupHeadToHead(group, completedSwiss);
      if (groupH2H) {
        for (const [pid, sc] of groupH2H.entries()) {
          h2hScores.set(pid, sc);
        }
      }
    }
  }

  const playerMap = new Map(activePlayers.map((p) => [p.playerId, p]));

  standings.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.buchholz !== a.buchholz) return b.buchholz - a.buchholz;
    const h2hDiff = (h2hScores.get(b.playerId) ?? 0) - (h2hScores.get(a.playerId) ?? 0);
    if (h2hDiff !== 0) return h2hDiff;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.blackGames !== a.blackGames) return b.blackGames - a.blackGames;
    const seedA = playerMap.get(a.playerId)?.seedRank ?? 9999;
    const seedB = playerMap.get(b.playerId)?.seedRank ?? 9999;
    if (seedA !== seedB) return seedA - seedB;
    return a.playerId.localeCompare(b.playerId);
  });

  standings.forEach((s, idx) => {
    s.rank = idx + 1;
  });

  return standings;
}

/**
 * Evaluates whether the top-2 Championship Final qualifiers are uniquely determined
 * by Points -> Buchholz -> Head-to-Head, or whether a qualification playoff is required.
 */
export function determineFinalistQualification(
  standings: TournamentStanding[],
  matches: TournamentMatch[]
): QualificationResolution {
  if (standings.length < 2) {
    throw new Error('At least 2 standings entries required to resolve finalists');
  }

  const completedSwiss = matches.filter(
    (m) => m.matchType === 'swiss' && m.status === 'completed'
  );

  const second = standings[1];
  const boundaryGroup = standings.filter(
    (s) => s.points === second.points && s.buchholz === second.buchholz
  );

  const first = standings[0];
  const isFirstStrictlyAhead =
    first.points > second.points ||
    (first.points === second.points && first.buchholz > second.buchholz);

  // Case 1: Only 1 player at rank 2 cutoff, OR top 2 are the only 2 in the top tie group
  if (boundaryGroup.length === 1 || (!isFirstStrictlyAhead && boundaryGroup.length === 2)) {
    return {
      needsPlayoff: false,
      finalists: [standings[0].playerId, standings[1].playerId],
      lockedFinalist1: null,
      playoffContenders: [],
      reason: 'Top two players qualified clearly on Swiss standings and Buchholz.',
    };
  }

  // Case 2: Check Head-to-Head within the boundary group
  const groupIds = boundaryGroup.map((s) => s.playerId);
  const h2h = computeGroupHeadToHead(groupIds, completedSwiss);

  if (h2h) {
    const sortedByH2H = [...groupIds].sort(
      (a, b) => (h2h.get(b) ?? 0) - (h2h.get(a) ?? 0)
    );
    const s0 = h2h.get(sortedByH2H[0]) ?? 0;
    const s1 = h2h.get(sortedByH2H[1]) ?? 0;

    if (isFirstStrictlyAhead) {
      // Need 1 player from boundaryGroup
      if (s0 > s1) {
        return {
          needsPlayoff: false,
          finalists: [first.playerId, sortedByH2H[0]],
          lockedFinalist1: null,
          playoffContenders: [],
          reason: '2nd finalist qualified via Head-to-Head tiebreaker.',
        };
      }
      const stillTiedFor2nd = sortedByH2H.filter((id) => (h2h.get(id) ?? 0) === s0);
      return {
        needsPlayoff: true,
        finalists: null,
        lockedFinalist1: first.playerId,
        playoffContenders: stillTiedFor2nd,
        reason: `${stillTiedFor2nd.length} players remain tied for 2nd place after Points, Buchholz, and Head-to-Head.`,
      };
    } else {
      // Need 2 players from boundaryGroup
      const s2 = sortedByH2H.length > 2 ? (h2h.get(sortedByH2H[2]) ?? -1) : -1;
      if (s1 > s2) {
        return {
          needsPlayoff: false,
          finalists: [sortedByH2H[0], sortedByH2H[1]],
          lockedFinalist1: null,
          playoffContenders: [],
          reason: 'Top two finalists qualified via Head-to-Head tiebreaker.',
        };
      }
      if (s0 > s1) {
        const tiedFor2nd = sortedByH2H.filter((id) => (h2h.get(id) ?? 0) === s1);
        return {
          needsPlayoff: true,
          finalists: null,
          lockedFinalist1: sortedByH2H[0],
          playoffContenders: tiedFor2nd,
          reason: `${tiedFor2nd.length} players remain tied for 2nd finalist spot after Head-to-Head.`,
        };
      }
      const allTied = sortedByH2H.filter((id) => (h2h.get(id) ?? 0) === s0);
      return {
        needsPlayoff: true,
        finalists: null,
        lockedFinalist1: null,
        playoffContenders: allTied,
        reason: `${allTied.length} players remain tied for Championship Final qualification.`,
      };
    }
  }

  return {
    needsPlayoff: true,
    finalists: null,
    lockedFinalist1: isFirstStrictlyAhead ? first.playerId : null,
    playoffContenders: groupIds,
    reason: isFirstStrictlyAhead
      ? `${groupIds.length} players tied on Points and Buchholz for 2nd finalist spot.`
      : `${groupIds.length} players tied on Points and Buchholz for Championship Final spots.`,
  };
}
