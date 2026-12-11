import type {
  TournamentMatch,
  TournamentPlayer,
  TournamentRound,
  TournamentStanding,
} from '../types.ts';

export interface PairedMatchAssignment {
  boardNumber: number;
  whitePlayerId: string;
  blackPlayerId: string;
}

export interface SwissRoundPairingOutput {
  pairs: PairedMatchAssignment[];
  byePlayerId: string | null;
  relaxedConstraints: string[];
}

interface ColorHistorySummary {
  lastColor: 'w' | 'b' | null;
  consecutiveSameColor: number;
}

/**
 * Computes each player's most recent Swiss color and consecutive same-color streak
 * deterministically using roundNumber order (never match completion timestamps).
 */
function buildColorHistory(
  players: TournamentPlayer[],
  swissMatches: TournamentMatch[],
  roundsById: Map<string, TournamentRound>
): Map<string, ColorHistorySummary> {
  const orderedMatches = [...swissMatches].sort((a, b) => {
    const rA = roundsById.get(a.roundId)?.roundNumber ?? 0;
    const rB = roundsById.get(b.roundId)?.roundNumber ?? 0;
    return rB - rA; // Most recent round first
  });

  const map = new Map<string, ColorHistorySummary>();
  for (const p of players) {
    let lastColor: 'w' | 'b' | null = null;
    let consecutiveSameColor = 0;

    for (const m of orderedMatches) {
      let col: 'w' | 'b' | null = null;
      if (m.whitePlayerId === p.playerId) col = 'w';
      else if (m.blackPlayerId === p.playerId) col = 'b';
      if (!col) continue;

      if (lastColor === null) {
        lastColor = col;
        consecutiveSameColor = 1;
      } else if (lastColor === col) {
        consecutiveSameColor++;
      } else {
        break;
      }
    }

    map.set(p.playerId, { lastColor, consecutiveSameColor });
  }
  return map;
}

/**
 * Deterministic exact Swiss pairing algorithm for 4-12 players.
 * Priority hierarchy:
 * 1. Hard invariants: every active player gets exactly 1 match or 1 bye; no self-pairs; no duplicate matches in round.
 * 2. Bye fairness: never give a 2nd bye if a player with fewer byes exists; prefer lowest score for bye.
 * 3. Rematch avoidance: avoid pairing any two players who already met in an earlier Swiss round.
 * 4. Score similarity: minimize sum of squared score differences (in half-point units).
 * 5. Color balance: avoid 3 consecutive same colors, keep |W - B| <= 1, alternate from previous round.
 *
 * Uses branch-and-bound over all matchings (max 10,395 leaves for N=12), guaranteeing
 * globally optimal constraint satisfaction and documented constraint relaxation only when mathematically forced.
 */
export function generateSwissRoundPairings(
  roundNumber: number,
  activePlayers: TournamentPlayer[],
  standings: TournamentStanding[],
  priorSwissMatches: TournamentMatch[],
  rounds: TournamentRound[]
): SwissRoundPairingOutput {
  if (activePlayers.length < 4 || activePlayers.length > 12) {
    throw new Error(`Unsupported active participant count: ${activePlayers.length}`);
  }

  const standingsMap = new Map(standings.map((s) => [s.playerId, s]));
  const roundsById = new Map(rounds.map((r) => [r.id, r]));

  // Canonical deterministic ordering (never uses completedAt)
  const ordered = [...activePlayers].sort((a, b) => {
    const sA = standingsMap.get(a.playerId);
    const sB = standingsMap.get(b.playerId);
    const ptsDiff = (sB?.points ?? 0) - (sA?.points ?? 0);
    if (ptsDiff !== 0) return ptsDiff;
    const bhDiff = (sB?.buchholz ?? 0) - (sA?.buchholz ?? 0);
    if (bhDiff !== 0) return bhDiff;
    const seedDiff = (a.seedRank ?? 9999) - (b.seedRank ?? 9999);
    if (seedDiff !== 0) return seedDiff;
    return a.playerId.localeCompare(b.playerId);
  });

  const n = ordered.length;

  // Round 1: pair directly by initial seeded shuffle (assigned once at tournament start)
  if (roundNumber === 1) {
    const byePlayerId = n % 2 === 1 ? ordered[n - 1].playerId : null;
    const pairs: PairedMatchAssignment[] = [];
    let boardNumber = 1;
    for (let i = 0; i + 1 < n; i += 2) {
      const whiteIdx = boardNumber % 2 === 1 ? i : i + 1;
      const blackIdx = boardNumber % 2 === 1 ? i + 1 : i;
      pairs.push({
        boardNumber,
        whitePlayerId: ordered[whiteIdx].playerId,
        blackPlayerId: ordered[blackIdx].playerId,
      });
      boardNumber++;
    }
    return { pairs, byePlayerId, relaxedConstraints: [] };
  }

  const pointsX2 = ordered.map((p) => Math.round((standingsMap.get(p.playerId)?.points ?? 0) * 2));
  const byeCounts = ordered.map((p) => standingsMap.get(p.playerId)?.byes ?? p.byeCount ?? 0);
  const colorBal = ordered.map((p) => standingsMap.get(p.playerId)?.colorBalance ?? 0);
  const colorHistory = buildColorHistory(ordered, priorSwissMatches, roundsById);
  const lastColor = ordered.map((p) => colorHistory.get(p.playerId)?.lastColor ?? null);
  const consecSame = ordered.map((p) => colorHistory.get(p.playerId)?.consecutiveSameColor ?? 0);

  const rematchMatrix: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const indexByPid = new Map(ordered.map((p, idx) => [p.playerId, idx]));
  for (const m of priorSwissMatches) {
    if (m.matchType !== 'swiss') continue;
    const i = indexByPid.get(m.whitePlayerId);
    const j = indexByPid.get(m.blackPlayerId);
    if (i !== undefined && j !== undefined) {
      rematchMatrix[i][j]++;
      rematchMatrix[j][i]++;
    }
  }

  const colorCost = (whiteIdx: number, blackIdx: number): number => {
    const newBalW = colorBal[whiteIdx] + 1;
    const newBalB = colorBal[blackIdx] - 1;
    return (
      (Math.abs(newBalW) >= 2 ? 500 : 0) +
      (Math.abs(newBalB) >= 2 ? 500 : 0) +
      (lastColor[whiteIdx] === 'w' && consecSame[whiteIdx] >= 2 ? 400 : 0) +
      (lastColor[blackIdx] === 'b' && consecSame[blackIdx] >= 2 ? 400 : 0) +
      (newBalW * newBalW + newBalB * newBalB) * 100 +
      (lastColor[whiteIdx] === 'w' ? 20 : 0) +
      (lastColor[blackIdx] === 'b' ? 20 : 0)
    );
  };

  let bestCost = Number.MAX_SAFE_INTEGER;
  let bestPairs: Array<[number, number]> = [];
  let bestByeIdx: number | null = null;

  const solve = (
    used: boolean[],
    currCost: number,
    currPairs: Array<[number, number]>,
    candidateByeIdx: number | null
  ) => {
    if (currCost >= bestCost) return;

    let first = -1;
    for (let k = 0; k < n; k++) {
      if (!used[k]) {
        first = k;
        break;
      }
    }

    if (first === -1) {
      bestCost = currCost;
      bestPairs = [...currPairs];
      bestByeIdx = candidateByeIdx;
      return;
    }

    // Order candidates to find optimal branch quickly for tight pruning
    const candidates: Array<{ j: number; whiteIdx: number; blackIdx: number; cost: number }> = [];
    for (let j = first + 1; j < n; j++) {
      if (used[j]) continue;
      const rematchCnt = rematchMatrix[first][j];
      const sd = pointsX2[first] - pointsX2[j];
      const costWB = colorCost(first, j);
      const costBW = colorCost(j, first) + 1; // deterministic tie-break prefers higher-ranked first as White
      const whiteIdx = costWB <= costBW ? first : j;
      const blackIdx = costWB <= costBW ? j : first;
      const pairCost =
        rematchCnt * 1_000_000_000 +
        sd * sd * 1_000_000 +
        Math.min(costWB, costBW);
      candidates.push({ j, whiteIdx, blackIdx, cost: pairCost });
    }
    candidates.sort((a, b) => a.cost - b.cost);

    for (const cand of candidates) {
      if (currCost + cand.cost >= bestCost) break;
      used[first] = true;
      used[cand.j] = true;
      currPairs.push([cand.whiteIdx, cand.blackIdx]);
      solve(used, currCost + cand.cost, currPairs, candidateByeIdx);
      currPairs.pop();
      used[first] = false;
      used[cand.j] = false;
    }
  };

  if (n % 2 === 0) {
    solve(Array(n).fill(false), 0, [], null);
  } else {
    // Try bye candidates from lowest-ranked up so equal-cost ties pick lowest score
    for (let b = n - 1; b >= 0; b--) {
      const byeCost = byeCounts[b] * 1_000_000_000_000 + pointsX2[b] * 2_000_000;
      if (byeCost >= bestCost) continue;
      const used = Array(n).fill(false);
      used[b] = true;
      solve(used, byeCost, [], b);
    }
  }

  const relaxedConstraints: string[] = [];
  const minByeCount = Math.min(...byeCounts);
  if (bestByeIdx !== null && byeCounts[bestByeIdx] > minByeCount) {
    relaxedConstraints.push('duplicate-bye-avoidance');
  }
  let rematchCountUsed = 0;
  let colorImbalanceUsed = false;
  for (const [wIdx, bIdx] of bestPairs) {
    if (rematchMatrix[wIdx][bIdx] > 0) rematchCountUsed++;
    if (Math.abs(colorBal[wIdx] + 1) >= 2 || Math.abs(colorBal[bIdx] - 1) >= 2) {
      colorImbalanceUsed = true;
    }
  }
  if (rematchCountUsed > 0) relaxedConstraints.push('rematch-avoidance');
  if (colorImbalanceUsed) relaxedConstraints.push('strict-color-alternation');

  // Sort boards by higher-ranked player's position for clean display
  const finalPairs: PairedMatchAssignment[] = bestPairs.map(([wIdx, bIdx], idx) => ({
    boardNumber: idx + 1,
    whitePlayerId: ordered[wIdx].playerId,
    blackPlayerId: ordered[bIdx].playerId,
  }));

  return {
    pairs: finalPairs,
    byePlayerId: bestByeIdx !== null ? ordered[bestByeIdx].playerId : null,
    relaxedConstraints,
  };
}
