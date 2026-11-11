import { Chess } from 'chess.js';
import type {
  AnalysisPreset,
  EngineLine,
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
import { isMoveInOpeningBook } from '../utils/openingBook.ts';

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
 * Classifies a move into Chess.com-style classifications:
 * - 'book' (📖): Recognized opening book move
 * - 'miss' (✕): Missed forced checkmate or missed huge winning advantage
 * - 'brilliant' (!!): Sacrificed material while remaining winning
 * - 'great' (!): Only move that preserves advantage
 * - 'best' (★): Engine's recommended move or forced move
 * - 'excellent' (👍): Close to best move
 * - 'good' (✓): Solid, playable move
 * - 'inaccuracy' (?!): Minor suboptimal choice
 * - 'mistake' (?): Concedes significant advantage
 * - 'blunder' (??): Decisive drop into a lost position or loss of piece
 */
export function classifyMove(
  centipawnLoss: number,
  winChanceLoss: number,
  isForced: boolean = false,
  isBestMove: boolean = false,
  threwAwayMate: boolean = false,
  isBook: boolean = false,
  ply: number = 1,
  playedEvalForMover: number = 0,
  bestEvalForMover: number = 0,
  isSacrifice: boolean = false
): MoveClassification {
  if (isBook) {
    return 'book';
  }

  if (isBestMove) {
    if (isSacrifice && playedEvalForMover >= 100) {
      return 'brilliant';
    }
    return 'best';
  }

  if (isForced) {
    return 'best';
  }

  if (threwAwayMate) {
    return 'miss';
  }

  // Missed huge win (e.g. Best was >= +4.0 pawns and played dropped to <= +0.5 pawns)
  if (bestEvalForMover >= 400 && playedEvalForMover <= 50) {
    return 'miss';
  }

  // Blunder conditions:
  // In the early opening (ply <= 16), offbeat moves like 2. Qf3 or 2. Qh5 that leave the
  // evaluation around [-1.5, +1.5] without losing material are INACCURACIES or MISTAKES, not blunders.
  const isEarlyOpening = ply <= 16;
  const isPlayableEval = playedEvalForMover >= -150;

  if (winChanceLoss >= 0.30 || centipawnLoss >= 300) {
    if (isEarlyOpening && isPlayableEval) {
      return 'mistake';
    }
    return 'blunder';
  }

  if (winChanceLoss >= 0.15 || centipawnLoss >= 130) {
    return 'mistake';
  }

  if (winChanceLoss >= 0.06 || centipawnLoss >= 50) {
    return 'inaccuracy';
  }

  if (winChanceLoss >= 0.025 || centipawnLoss >= 25) {
    return 'good';
  }

  if (winChanceLoss >= 0.01 || centipawnLoss >= 10) {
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
  // If the move delivered checkmate (playedMate === 0), mate was definitely NOT thrown away!
  if (playedMate === 0) {
    return false;
  }
  if (mover === 'w') {
    return bestMate !== null && bestMate > 0 && (playedMate === null || playedMate < 0);
  } else {
    return bestMate !== null && bestMate < 0 && (playedMate === null || playedMate > 0);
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
  threwAwayMate: boolean,
  openingName?: string
): string {
  if (classification === 'book') {
    return `Book move. Standard opening theory${openingName ? ` (${openingName})` : ''}.`;
  }

  if (isForced) {
    return 'This was the only legal move available in the position.';
  }

  if (threwAwayMate) {
    return `Missed checkmate! Overlooked a forced checkmate. ${bestMoveSan} was winning immediately.`;
  }

  const lossInPawns = (centipawnLoss / 100).toFixed(1);
  const lossText = centipawnLoss > 20 ? ` (eval loss: -${lossInPawns})` : '';

  switch (classification) {
    case 'brilliant':
      return `Brilliant move (!!)! You found a stunning tactical idea that maintains winning control.`;

    case 'great':
      return `A great move (!)! The only move in the position that keeps the edge.`;

    case 'best':
      if (playedSan === bestMoveSan || !bestMoveSan) {
        return `The best move (★)! Precision play that matches the engine's highest evaluation.`;
      }
      return `An optimal alternative to ${bestMoveSan}, keeping equal pressure and advantage.`;

    case 'excellent':
      return `An excellent move (👍)! Almost as sharp as the engine's recommendation of ${bestMoveSan}${lossText}.`;

    case 'good':
      return `A solid move (✓). ${playedSan} remains viable, keeping the position playable${lossText}.`;

    case 'inaccuracy':
      return `An inaccuracy (?!). ${playedSan} concedes slight counterplay. ${bestMoveSan} was more precise${lossText}.`;

    case 'mistake':
      return `A mistake (?). ${bestMoveSan} was significantly stronger${lossText}.`;

    case 'blunder':
      return `A blunder (??). A serious mistake that damages your position. ${bestMoveSan} was required${lossText}.`;

    case 'miss':
      return `A missed win (✕)! You overlooked a winning tactical opportunity. ${bestMoveSan} was dominant.`;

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

  // Convert raw topLines to SAN
  const topLines: EngineLine[] = (evalResult.topLines || []).map((tl) => ({
    ...tl,
    san: uciToSan(fen, tl.uci),
    pvSan: pvToSan(fen, tl.pv),
  }));

  return {
    fen,
    depth,
    evalScore: evalResult.evalScore,
    mate: evalResult.mate,
    bestMoveUci: evalResult.bestMoveUci,
    bestMoveSan,
    pv: evalResult.pv,
    pvSan,
    topLines,
  };
}

/**
 * Performs complete sequential move-by-move game review powered by Stockfish.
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
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
    miss: 0,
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
  const historySan: string[] = [];
  let detectedOpeningName: string | undefined;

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
    historySan.push(san);

    // Check opening book
    const bookCheck = isMoveInOpeningBook(historySan);
    const isBook = bookCheck.isBook;
    if (bookCheck.openingName && bookCheck.openingName !== 'Starting Position') {
      detectedOpeningName = bookCheck.openingName;
    }

    // 3. Evaluate position AFTER move to find playedEval
    let playedEval: number;
    let playedMate: number | null;

    if (chess.isCheckmate()) {
      // Mover just delivered checkmate!
      playedEval = mover === 'w' ? 10000 : -10000;
      playedMate = 0;
    } else if (chess.isDraw()) {
      playedEval = 0;
      playedMate = null;
    } else {
      const afterEval = await evaluatePositionCached(fenAfter, depth, engine);
      playedEval = afterEval.evalScore;
      playedMate = afterEval.mate;
    }

    // 4. Calculate centipawn loss from the mover's perspective
    const rawCpLoss = mover === 'w' ? bestEval - playedEval : playedEval - bestEval;
    const centipawnLoss = isBook ? 0 : Math.max(0, Math.round(rawCpLoss));

    // 5. Calculate win probability loss
    const winProbBefore = winProb(bestEval);
    const winProbAfter = winProb(playedEval);
    const rawWinLoss = mover === 'w' ? winProbBefore - winProbAfter : winProbAfter - winProbBefore;
    const winChanceLoss = isBook ? 0 : Math.max(0, Math.round(rawWinLoss * 10000) / 10000);

    // Evals from mover's perspective
    const playedEvalForMover = mover === 'w' ? playedEval : -playedEval;
    const bestEvalForMover = mover === 'w' ? bestEval : -bestEval;

    // 6. Classification
    const isCheckmate = chess.isCheckmate();
    const isBestMove = uci.toLowerCase() === bestMoveUci.toLowerCase();
    const threwAwayMate = isCheckmate ? false : didThrowAwayMate(mover, bestMate, playedMate);

    const classification = classifyMove(
      centipawnLoss,
      winChanceLoss,
      isForced,
      isBestMove,
      threwAwayMate,
      isBook,
      ply,
      playedEvalForMover,
      bestEvalForMover
    );

    // 7. Accuracy calculation using CAPS formula
    const moveAccuracy = isBook ? 100 : calculateMoveAccuracy(winChanceLoss);
    if (mover === 'w') {
      whiteAccuracies.push(moveAccuracy);
      whiteStats[classification]++;
    } else {
      blackAccuracies.push(moveAccuracy);
      blackStats[classification]++;
    }

    // 8. Top 3 recommended lines from Stockfish
    const topLines: EngineLine[] = (beforeEval.topLines || []).map((tl) => ({
      ...tl,
      san: uciToSan(fenBefore, tl.uci),
      pvSan: pvToSan(fenBefore, tl.pv),
    }));

    // 9. Explanation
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
      threwAwayMate,
      bookCheck.openingName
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
      topLines,
      openingName: bookCheck.openingName,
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
    openingName: detectedOpeningName,
  };
}
