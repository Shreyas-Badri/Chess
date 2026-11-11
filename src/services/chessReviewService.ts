import { Chess } from 'chess.js';
import type {
  AnalysisPreset,
  GameReviewData,
  MoveClassification,
  MoveInput,
  PositionEvaluation,
  RawEngineEval,
  SinglePositionAnalysis,
} from '../types/review.ts';
import { ANALYSIS_DEPTHS } from '../types/review.ts';
import {
  getStockfishEngine,
  type StockfishEngine,
} from '../utils/stockfishWorker.ts';

// In-memory cache for raw engine evaluations keyed by `${fen}_${depth}`
export const positionEvaluationCache = new Map<string, RawEngineEval>();

// In-memory cache for move evaluations keyed by `${fenBefore}_${depth}_${uci}`
export const moveEvaluationCache = new Map<string, PositionEvaluation>();

/**
 * Clears the in-memory evaluation caches.
 */
export function clearReviewCache(): void {
  positionEvaluationCache.clear();
  moveEvaluationCache.clear();
}

/**
 * Win probability using the standard chess formula:
 * winProb(cp) = 1 / (1 + 10^(-cp / 400))
 * Returns value between 0.0 (certain loss) and 1.0 (certain win) for White.
 */
export function winProb(cp: number): number {
  return 1 / (1 + Math.pow(10, -cp / 400));
}

/**
 * Calculates single move accuracy percentage (0 - 100) using the CAPS formula:
 * Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * (winLoss * 100)) - 3.1669))
 * @param winChanceLoss Win probability lost by mover (0.0 to 1.0)
 */
export function calculateMoveAccuracy(winChanceLoss: number): number {
  const clampedLoss = Math.max(0, winChanceLoss * 100);
  const rawAccuracy = 103.1668 * Math.exp(-0.04354 * clampedLoss) - 3.1669;
  return Math.max(0, Math.min(100, rawAccuracy));
}

/**
 * Classifies a move based on centipawn loss and win chance loss:
 * - Forced move (1 legal move) -> 'best'
 * - Engine top move -> 'best'
 * - Missed forced checkmate -> 'blunder'
 * - Best: loss <= 15 and winChanceLoss <= 0.02
 * - Excellent: loss <= 35 and winChanceLoss <= 0.05
 * - Good: loss <= 75 and winChanceLoss <= 0.09
 * - Inaccuracy: loss <= 150 and winChanceLoss <= 0.16
 * - Mistake: loss <= 300 and winChanceLoss <= 0.28
 * - Blunder: loss > 300 or winChanceLoss > 0.28
 */
export function classifyMove(
  centipawnLoss: number,
  winChanceLoss: number,
  isForced: boolean = false,
  isBestMove: boolean = false,
  threwAwayMate: boolean = false
): MoveClassification {
  if (isForced || isBestMove) {
    return 'best';
  }
  if (threwAwayMate) {
    return 'blunder';
  }
  if (winChanceLoss > 0.28 || centipawnLoss > 300) {
    return 'blunder';
  }
  if (winChanceLoss > 0.16 || centipawnLoss > 150) {
    return 'mistake';
  }
  if (winChanceLoss > 0.09 || centipawnLoss > 75) {
    return 'inaccuracy';
  }
  if (winChanceLoss > 0.05 || centipawnLoss > 35) {
    return 'good';
  }
  if (winChanceLoss > 0.02 || centipawnLoss > 15) {
    return 'excellent';
  }
  return 'best';
}

/**
 * Checks whether the mover threw away a forced checkmate.
 */
export function didThrowAwayMate(
  mover: 'w' | 'b',
  bestMate: number | null,
  playedMate: number | null
): boolean {
  if (mover === 'w') {
    return bestMate !== null && bestMate > 0 && (playedMate === null || playedMate <= 0);
  } else {
    return bestMate !== null && bestMate < 0 && (playedMate === null || playedMate >= 0);
  }
}

/**
 * Converts a UCI move string (e.g. "e2e4", "e7e8q") into Standard Algebraic Notation (SAN)
 * in the context of the given FEN.
 */
export function uciToSan(fen: string, uci: string): string {
  if (!uci || uci.length < 4) return uci || '';
  try {
    const temp = new Chess(fen);
    const from = uci.substring(0, 2);
    const to = uci.substring(2, 4);
    const promotion = uci.length > 4 ? uci.charAt(4).toLowerCase() : undefined;
    const move = temp.move({ from, to, promotion });
    return move ? move.san : uci;
  } catch {
    return uci;
  }
}

/**
 * Converts an array of UCI PV moves into an array of SAN moves.
 */
export function pvToSan(fen: string, pv: string[]): string[] {
  const pvSan: string[] = [];
  try {
    const temp = new Chess(fen);
    for (const uci of pv) {
      if (!uci || uci.length < 4) break;
      const from = uci.substring(0, 2);
      const to = uci.substring(2, 4);
      const promotion = uci.length > 4 ? uci.charAt(4).toLowerCase() : undefined;
      const move = temp.move({ from, to, promotion });
      if (!move) break;
      pvSan.push(move.san);
    }
  } catch {
    // If invalid sequence, return whatever was converted
  }
  return pvSan;
}

/**
 * Generates clear, human-readable educational move explanations comparing
 * the played move with the engine's recommended best move.
 */
export function generateMoveExplanation(
  classification: MoveClassification,
  playedSan: string,
  bestMoveSan: string,
  centipawnLoss: number,
  _mover: 'w' | 'b',
  _playedEval: number,
  _bestEval: number,
  _playedMate: number | null,
  _bestMate: number | null,
  isForced: boolean,
  threwAwayMate: boolean
): string {
  if (isForced) {
    return 'This was the only legal move available in the position.';
  }

  if (threwAwayMate) {
    return `Critical blunder! Missed a forced checkmate. ${bestMoveSan} was winning immediately.`;
  }

  const lossInPawns = (centipawnLoss / 100).toFixed(1);
  const lossText = centipawnLoss > 20 ? ` (eval loss: -${lossInPawns})` : '';

  switch (classification) {
    case 'best':
      if (playedSan === bestMoveSan || !bestMoveSan) {
        return `The best move! Precision play that maintains the engine's highest evaluation.`;
      }
      return `An optimal alternative to ${bestMoveSan}, keeping equal pressure and advantage.`;

    case 'excellent':
      return `An excellent move! Almost as sharp as the engine's recommendation of ${bestMoveSan}${lossText}.`;

    case 'good':
      return `A solid move. ${playedSan} remains viable, though ${bestMoveSan} was slightly more ambitious${lossText}.`;

    case 'inaccuracy':
      return `An inaccuracy. ${playedSan} allows counterplay. ${bestMoveSan} was more precise${lossText}.`;

    case 'mistake':
      return `A mistake that concessions advantage. ${bestMoveSan} was much stronger${lossText}.`;

    case 'blunder':
      return `A serious blunder that significantly hurts your position. ${bestMoveSan} was required to stay ahead${lossText}.`;

    default:
      return `${playedSan} played. Engine recommended ${bestMoveSan}.`;
  }
}

/**
 * Evaluates a single position at given depth with caching.
 */
async function evaluatePositionCached(
  fen: string,
  depth: number,
  engine: StockfishEngine
): Promise<RawEngineEval> {
  const cacheKey = `${fen}_${depth}`;
  if (positionEvaluationCache.has(cacheKey)) {
    return positionEvaluationCache.get(cacheKey)!;
  }

  const result = await engine.evaluatePosition(fen, depth);
  positionEvaluationCache.set(cacheKey, result);
  return result;
}

/**
 * Analyze an individual position at higher depth for single-position deep analysis.
 */
export async function analyzeSinglePosition(
  fen: string,
  depth: number = 18,
  engine?: StockfishEngine
): Promise<SinglePositionAnalysis> {
  const sfEngine = engine || getStockfishEngine();
  await sfEngine.init();

  const evalResult = await evaluatePositionCached(fen, depth, sfEngine);
  const bestMoveSan = uciToSan(fen, evalResult.bestMoveUci);
  const pvSan = pvToSan(fen, evalResult.pv);

  return {
    fen,
    depth,
    evalScore: evalResult.evalScore,
    mate: evalResult.mate,
    bestMoveUci: evalResult.bestMoveUci,
    bestMoveSan,
    pv: evalResult.pv,
    pvSan,
  };
}

/**
 * Performs complete sequential move-by-move game review powered by Stockfish.
 *
 * @param moves List of moves played in the game ({ from, to, promotion })
 * @param initialFen Starting board FEN (defaults to standard starting position)
 * @param depthPreset Analysis depth preset: 'quick' (10), 'standard' (14), 'deep' (18)
 * @param onProgress Callback invoked after each move is analyzed
 * @param isCancelled Optional cancellation check function
 * @param engineInstance Optional custom StockfishEngine instance (useful for testing)
 */
export async function analyzeGame(
  moves: MoveInput[],
  initialFen: string = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  depthPreset: AnalysisPreset = 'standard',
  onProgress?: (analyzed: number, total: number, latest: PositionEvaluation) => void,
  isCancelled?: () => boolean,
  engineInstance?: StockfishEngine
): Promise<GameReviewData> {
  const emptyStats: Record<MoveClassification, number> = {
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  };

  if (!moves || moves.length === 0) {
    return {
      whiteAccuracy: 100,
      blackAccuracy: 100,
      whiteStats: { ...emptyStats },
      blackStats: { ...emptyStats },
      evaluations: [],
      initialFen,
      totalPlies: 0,
    };
  }

  const depth = ANALYSIS_DEPTHS[depthPreset] ?? 14;
  const engine = engineInstance || getStockfishEngine();
  await engine.init();

  const chess = new Chess(initialFen);
  const evaluations: PositionEvaluation[] = [];
  const whiteStats: Record<MoveClassification, number> = { ...emptyStats };
  const blackStats: Record<MoveClassification, number> = { ...emptyStats };
  const whiteAccuracies: number[] = [];
  const blackAccuracies: number[] = [];

  for (let i = 0; i < moves.length; i++) {
    if (isCancelled?.()) {
      break;
    }

    const moveInput = moves[i];
    const fenBefore = chess.fen();
    const mover = chess.turn(); // 'w' | 'b'
    const ply = i + 1;
    const moveNumber = Math.floor(i / 2) + 1;

    // Determine legal moves in position before move to check for forced move
    const legalMovesBefore = chess.moves({ verbose: true });
    const isForced = legalMovesBefore.length === 1;

    // 1. Evaluate position BEFORE move to find best move and optimal eval
    const beforeEval = await evaluatePositionCached(fenBefore, depth, engine);
    const bestMoveUci = beforeEval.bestMoveUci;
    const bestMoveSan = uciToSan(fenBefore, bestMoveUci);
    const bestEval = beforeEval.evalScore;
    const bestMate = beforeEval.mate;

    // 2. Play the move on the board
    const moveResult = chess.move({
      from: moveInput.from,
      to: moveInput.to,
      promotion: moveInput.promotion || 'q',
    });

    if (!moveResult) {
      throw new Error(
        `Illegal move encountered at ply ${ply} (${mover === 'w' ? 'White' : 'Black'} ${moveInput.from}->${moveInput.to})`
      );
    }

    const san = moveResult.san;
    const uci = `${moveResult.from}${moveResult.to}${moveResult.promotion || ''}`;
    const fenAfter = chess.fen();

    // 3. Evaluate position AFTER move to find playedEval
    let playedEval: number;
    let playedMate: number | null;

    if (chess.isCheckmate()) {
      // Mover just delivered checkmate!
      if (mover === 'w') {
        playedEval = 10000;
        playedMate = 0;
      } else {
        playedEval = -10000;
        playedMate = 0;
      }
    } else if (chess.isDraw()) {
      // Position ended in a draw (stalemate, repetition, etc.)
      playedEval = 0;
      playedMate = null;
    } else {
      const afterEval = await evaluatePositionCached(fenAfter, depth, engine);
      playedEval = afterEval.evalScore;
      playedMate = afterEval.mate;
    }

    // 4. Calculate centipawn loss from the mover's perspective
    // mover === 'w' ? bestEval - playedEval : playedEval - bestEval
    const rawCpLoss = mover === 'w' ? bestEval - playedEval : playedEval - bestEval;
    const centipawnLoss = Math.max(0, Math.round(rawCpLoss));

    // 5. Calculate win probability loss
    // winProb is from White's perspective
    const winProbBefore = winProb(bestEval);
    const winProbAfter = winProb(playedEval);
    const rawWinLoss = mover === 'w' ? winProbBefore - winProbAfter : winProbAfter - winProbBefore;
    const winChanceLoss = Math.max(0, Math.round(rawWinLoss * 10000) / 10000);

    // 6. Classification
    const isBestMove = uci.toLowerCase() === bestMoveUci.toLowerCase();
    const threwAwayMate = didThrowAwayMate(mover, bestMate, playedMate);
    const classification = classifyMove(
      centipawnLoss,
      winChanceLoss,
      isForced,
      isBestMove,
      threwAwayMate
    );

    // 7. Accuracy calculation using CAPS formula
    const moveAccuracy = calculateMoveAccuracy(winChanceLoss);
    if (mover === 'w') {
      whiteAccuracies.push(moveAccuracy);
      whiteStats[classification]++;
    } else {
      blackAccuracies.push(moveAccuracy);
      blackStats[classification]++;
    }

    // 8. Explanation
    const explanation = generateMoveExplanation(
      classification,
      san,
      bestMoveSan,
      centipawnLoss,
      mover,
      playedEval,
      bestEval,
      playedMate,
      bestMate,
      isForced,
      threwAwayMate
    );

    const positionEval: PositionEvaluation = {
      ply,
      moveNumber,
      color: mover,
      san,
      uci,
      from: moveResult.from,
      to: moveResult.to,
      fenBefore,
      fenAfter,
      playedEval,
      playedMate,
      bestMoveUci,
      bestMoveSan,
      bestEval,
      bestMate,
      centipawnLoss,
      winChanceLoss,
      classification,
      explanation,
      pv: beforeEval.pv || [],
    };

    // Cache the move evaluation
    moveEvaluationCache.set(`${fenBefore}_${depth}_${uci}`, positionEval);
    evaluations.push(positionEval);

    onProgress?.(i + 1, moves.length, positionEval);
  }

  const whiteAccuracy =
    whiteAccuracies.length > 0
      ? Math.round(
          (whiteAccuracies.reduce((sum, val) => sum + val, 0) / whiteAccuracies.length) * 10
        ) / 10
      : 100;

  const blackAccuracy =
    blackAccuracies.length > 0
      ? Math.round(
          (blackAccuracies.reduce((sum, val) => sum + val, 0) / blackAccuracies.length) * 10
        ) / 10
      : 100;

  return {
    whiteAccuracy,
    blackAccuracy,
    whiteStats,
    blackStats,
    evaluations,
    initialFen,
    totalPlies: evaluations.length,
  };
}
