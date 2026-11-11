import {
  winProb,
  calculateMoveAccuracy,
  classifyMove,
  didThrowAwayMate,
  uciToSan,
  pvToSan,
  generateMoveExplanation,
  analyzeGame,
  analyzeSinglePosition,
  clearReviewCache,
  positionEvaluationCache,
  moveEvaluationCache,
} from '../src/services/chessReviewService.ts';

import {
  parseUciInfoLine,
  parseBestMoveLine,
  normalizeEvalToWhite,
  getStockfishWorkerScriptUrl,
} from '../src/utils/stockfishWorker.ts';

function assert(condition, message) {
  if (!condition) {
    console.error(`❌ FAILED: ${message}`);
    process.exit(1);
  } else {
    console.log(`✅ PASSED: ${message}`);
  }
}

function assertClose(actual, expected, tolerance, message) {
  if (Math.abs(actual - expected) > tolerance) {
    console.error(`❌ FAILED: ${message} (expected ~${expected}, got ${actual}, diff ${Math.abs(actual - expected)})`);
    process.exit(1);
  } else {
    console.log(`✅ PASSED: ${message} (value: ${actual})`);
  }
}

console.log('====================================================');
console.log('   CHESS GAME REVIEW SERVICE & STOCKFISH TESTS      ');
console.log('====================================================\n');

// ----------------------------------------------------
// 1. Stockfish Worker Script Selection
// ----------------------------------------------------
console.log('--- 1. Worker Script Selection ---');
{
  const scriptUrl = getStockfishWorkerScriptUrl();
  assert(
    scriptUrl === '/stockfish/stockfish.wasm.js' || scriptUrl === '/stockfish/stockfish.js',
    `Worker URL resolves to valid Stockfish script: ${scriptUrl}`
  );
}

// ----------------------------------------------------
// 2. UCI Output Parsing
// ----------------------------------------------------
console.log('\n--- 2. UCI Output Parsing ---');
{
  const cpLine = 'info depth 14 seldepth 20 multipv 1 score cp 35 nodes 15200 nps 800000 tbhits 0 time 19 pv e2e4 c7c5 g1f3';
  const parsedCp = parseUciInfoLine(cpLine);
  assert(parsedCp !== null, 'Parses cp info line successfully');
  assert(parsedCp.depth === 14, `Parsed depth 14 (got ${parsedCp.depth})`);
  assert(parsedCp.cp === 35, `Parsed cp 35 (got ${parsedCp.cp})`);
  assert(parsedCp.mate === null, 'Parsed mate is null for cp line');
  assert(parsedCp.pv.length === 3 && parsedCp.pv[0] === 'e2e4', `Parsed PV array correctly (got ${parsedCp.pv})`);

  const mateLine = 'info depth 8 score mate 3 pv f7f8q e8f8 g1g8';
  const parsedMate = parseUciInfoLine(mateLine);
  assert(parsedMate !== null, 'Parses mate info line successfully');
  assert(parsedMate.mate === 3, `Parsed mate in 3 (got ${parsedMate.mate})`);
  assert(parsedMate.cp === 9700, `Converted mate 3 to centipawns: 9700 (got ${parsedMate.cp})`);
  assert(parsedMate.pv[0] === 'f7f8q', 'Parsed promotion move in PV correctly');

  const negMateLine = 'info depth 6 score mate -2 pv d8d1 e2d1';
  const parsedNegMate = parseUciInfoLine(negMateLine);
  assert(parsedNegMate.mate === -2, `Parsed mate in -2 (got ${parsedNegMate.mate})`);
  assert(parsedNegMate.cp === -9800, `Converted mate -2 to centipawns: -9800 (got ${parsedNegMate.cp})`);

  const bestMoveLine = 'bestmove e2e4 ponder e7e5';
  const parsedBest = parseBestMoveLine(bestMoveLine);
  assert(parsedBest !== null, 'Parses bestmove line');
  assert(parsedBest.bestMoveUci === 'e2e4', `Parsed bestMoveUci e2e4 (got ${parsedBest.bestMoveUci})`);
  assert(parsedBest.ponder === 'e7e5', `Parsed ponder e7e5 (got ${parsedBest.ponder})`);

  const noneBest = parseBestMoveLine('bestmove (none)');
  assert(noneBest.bestMoveUci === '', 'Handles bestmove (none) gracefully');
}

// ----------------------------------------------------
// 3. Perspective Normalization
// ----------------------------------------------------
console.log('\n--- 3. Perspective Normalization to White ---');
{
  // White to move: score remains unchanged
  const wEval = normalizeEvalToWhite('w', 60, null);
  assert(wEval.evalScore === 60 && wEval.mate === null, 'White to move +60 cp stays +60 cp');

  // Black to move: score inverted
  const bEval = normalizeEvalToWhite('b', 60, null);
  assert(bEval.evalScore === -60 && bEval.mate === null, 'Black to move +60 cp inverts to -60 cp for White');

  // White has mate in 2
  const wMate = normalizeEvalToWhite('w', 9800, 2);
  assert(wMate.evalScore === 9800 && wMate.mate === 2, 'White to move mate 2 stays +9800 / +2');

  // Black is getting mated in 2 (from Black side-to-move, score is -2) -> White has mate in 2 (+2)
  const bMated = normalizeEvalToWhite('b', -9800, -2);
  assert(bMated.evalScore === 9800 && bMated.mate === 2, 'Black to move mate -2 inverts to White mate +2');

  // Black has mate in 3 (from Black side-to-move, score is +3) -> White is getting mated (-3)
  const bMating = normalizeEvalToWhite('b', 9700, 3);
  assert(bMating.evalScore === -9700 && bMating.mate === -3, 'Black to move mate +3 inverts to White mate -3');
}

// ----------------------------------------------------
// 4. Win Probability Formula
// ----------------------------------------------------
console.log('\n--- 4. Win Probability Math ---');
{
  assertClose(winProb(0), 0.5, 0.0001, 'winProb(0) is 50%');
  assertClose(winProb(400), 0.9091, 0.001, 'winProb(+400 cp) is ~90.9% for White');
  assertClose(winProb(-400), 0.0909, 0.001, 'winProb(-400 cp) is ~9.09% for White');
  assert(winProb(9000) > 0.9999, 'winProb(+9000 cp) approaches 100%');
  assert(winProb(-9000) < 0.0001, 'winProb(-9000 cp) approaches 0%');
}

// ----------------------------------------------------
// 5. CAPS Accuracy Formula
// ----------------------------------------------------
console.log('\n--- 5. CAPS Accuracy Math ---');
{
  assertClose(calculateMoveAccuracy(0), 100.0, 0.01, '0% winLoss gives 100.0% accuracy');
  assertClose(calculateMoveAccuracy(0.02), 91.39, 0.2, '2% winLoss gives ~91.4% accuracy');
  assertClose(calculateMoveAccuracy(0.05), 79.79, 0.2, '5% winLoss gives ~79.8% accuracy');
  assertClose(calculateMoveAccuracy(0.10), 63.58, 0.2, '10% winLoss gives ~63.6% accuracy');
  assertClose(calculateMoveAccuracy(0.30), 24.77, 0.2, '30% winLoss gives ~24.8% accuracy');
  assertClose(calculateMoveAccuracy(0.80), 0.0, 0.01, '80% winLoss gives ~0.0% accuracy');
  assert(calculateMoveAccuracy(0.85) === 0, '85% winLoss is clamped to 0% accuracy');
}

// ----------------------------------------------------
// 6. Move Classification Logic
// ----------------------------------------------------
console.log('\n--- 6. Move Classification Logic ---');
{
  // Forced move
  assert(classifyMove(200, 0.20, true, false, false) === 'best', 'Forced move is always classified as best');

  // Played engine top move
  assert(classifyMove(0, 0.0, false, true, false) === 'best', 'Engine top move is classified as best');

  // Threw away mate
  assert(classifyMove(10, 0.01, false, false, true) === 'blunder', 'Throwing away mate is classified as blunder');

  // Thresholds
  // Best: loss <= 15 and winChanceLoss <= 0.02
  assert(classifyMove(10, 0.01) === 'best', 'Loss 10 cp / 0.01 WCL is best');
  assert(classifyMove(15, 0.02) === 'best', 'Loss 15 cp / 0.02 WCL boundary is best');

  // Excellent: loss <= 35 and winChanceLoss <= 0.05
  assert(classifyMove(25, 0.03) === 'excellent', 'Loss 25 cp / 0.03 WCL is excellent');
  assert(classifyMove(35, 0.05) === 'excellent', 'Loss 35 cp / 0.05 WCL boundary is excellent');

  // Good: loss <= 75 and winChanceLoss <= 0.09
  assert(classifyMove(50, 0.07) === 'good', 'Loss 50 cp / 0.07 WCL is good');
  assert(classifyMove(75, 0.09) === 'good', 'Loss 75 cp / 0.09 WCL boundary is good');

  // Inaccuracy: loss <= 150 and winChanceLoss <= 0.16
  assert(classifyMove(110, 0.12) === 'inaccuracy', 'Loss 110 cp / 0.12 WCL is inaccuracy');
  assert(classifyMove(150, 0.16) === 'inaccuracy', 'Loss 150 cp / 0.16 WCL boundary is inaccuracy');

  // Mistake: loss <= 300 and winChanceLoss <= 0.28
  assert(classifyMove(220, 0.22) === 'mistake', 'Loss 220 cp / 0.22 WCL is mistake');
  assert(classifyMove(300, 0.28) === 'mistake', 'Loss 300 cp / 0.28 WCL boundary is mistake');

  // Blunder: loss > 300 or winChanceLoss > 0.28
  assert(classifyMove(400, 0.35) === 'blunder', 'Loss 400 cp / 0.35 WCL is blunder');
  assert(classifyMove(200, 0.30) === 'blunder', 'WCL > 0.28 is blunder even if cp loss is moderate');
  assert(classifyMove(350, 0.10) === 'blunder', 'cp loss > 300 is blunder');
}

// ----------------------------------------------------
// 7. Missed Forced Checkmate Detection
// ----------------------------------------------------
console.log('\n--- 7. Missed Forced Checkmate Detection ---');
{
  // White had M2, played M1: kept mate
  assert(!didThrowAwayMate('w', 2, 1), 'White kept mate (best M2, played M1) -> not thrown away');

  // White had M2, played non-mating move (playedMate = null)
  assert(didThrowAwayMate('w', 2, null), 'White had M2, lost mate -> thrown away');

  // Black had -M3, played -M2: kept mate
  assert(!didThrowAwayMate('b', -3, -2), 'Black kept mate (best -M3, played -M2) -> not thrown away');

  // Black had -M3, played move allowing White to escape (playedMate = null)
  assert(didThrowAwayMate('b', -3, null), 'Black had -M3, lost mate -> thrown away');

  // White was getting mated (bestMate = -2)
  assert(!didThrowAwayMate('w', -2, -1), 'White was being mated -> cannot throw away mate');
}

// ----------------------------------------------------
// 8. UCI to SAN & Move Explanations
// ----------------------------------------------------
console.log('\n--- 8. UCI to SAN & Move Explanations ---');
{
  const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  assert(uciToSan(startFen, 'e2e4') === 'e4', 'Converts e2e4 to e4');
  assert(uciToSan(startFen, 'g1f3') === 'Nf3', 'Converts g1f3 to Nf3');

  const pv = ['e2e4', 'e7e5', 'g1f3'];
  const pvSan = pvToSan(startFen, pv);
  assert(pvSan.length === 3 && pvSan[0] === 'e4' && pvSan[1] === 'e5' && pvSan[2] === 'Nf3', 'Converts PV array to SAN');

  const bestExp = generateMoveExplanation('best', 'e4', 'e4', 0, 'w', 30, 30, null, null, false, false);
  assert(bestExp.includes('best move'), 'Explanation contains "best move"');

  const blunderExp = generateMoveExplanation('blunder', 'g4', 'd4', 350, 'w', -320, 30, null, null, false, false);
  assert(blunderExp.includes('blunder') && blunderExp.includes('d4'), 'Blunder explanation includes alternative d4');

  const mateExp = generateMoveExplanation('blunder', 'a3', 'Qxf7#', 500, 'w', 200, 10000, null, 1, false, true);
  assert(mateExp.includes('forced checkmate'), 'Missed mate explanation mentions forced checkmate');
}

// ----------------------------------------------------
// 9. Full Game Simulation with Mock Engine
// ----------------------------------------------------
console.log('\n--- 9. Full Game Simulation with Mock Engine ---');

class MockStockfishEngine {
  constructor() {
    this.evalCallCount = 0;
    this.evaluatedFens = new Set();
  }

  async init() {
    return Promise.resolve();
  }

  async evaluatePosition(fen, depth) {
    this.evalCallCount++;
    this.evaluatedFens.add(`${fen}_${depth}`);

    // Deterministic evaluations based on position
    if (fen.includes('r1bqkb1r/pppp1ppp/2n5/4p2Q/2B1n3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 4')) {
      // White has Qxf7# (mate in 1)
      return {
        evalScore: 9900,
        mate: 1,
        bestMoveUci: 'h5f7',
        pv: ['h5f7'],
        depth,
      };
    }

    if (fen.includes('r1bqk1nr/pppp1ppp/2n5/4p3/1bB1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4')) {
      // Standard opening position
      return {
        evalScore: 25,
        mate: null,
        bestMoveUci: 'e1g1',
        pv: ['e1g1', 'g8f6'],
        depth,
      };
    }

    // Default response for opening moves
    const side = fen.split(' ')[1];
    return {
      evalScore: side === 'w' ? 20 : 15,
      mate: null,
      bestMoveUci: side === 'w' ? 'e2e4' : 'e7e5',
      pv: side === 'w' ? ['e2e4', 'e7e5'] : ['e7e5', 'g1f3'],
      depth,
    };
  }

  stop() {}
  terminate() {}
}

{
  clearReviewCache();
  const mockEngine = new MockStockfishEngine();

  // Test empty moves
  const emptyReview = await analyzeGame([], undefined, 'standard', undefined, undefined, mockEngine);
  assert(emptyReview.totalPlies === 0, 'Empty game returns 0 plies');
  assert(emptyReview.whiteAccuracy === 100 && emptyReview.blackAccuracy === 100, 'Empty game returns 100% accuracy');

  // Test 4-ply opening: 1. e4 e5 2. Nf3 Nc6
  const moves = [
    { from: 'e2', to: 'e4' },
    { from: 'e7', to: 'e5' },
    { from: 'g1', to: 'f3' },
    { from: 'b8', to: 'c6' },
  ];

  let progressCalls = 0;
  const review = await analyzeGame(
    moves,
    undefined,
    'standard',
    (analyzed, total, latest) => {
      progressCalls++;
      assert(analyzed <= total, `Progress callback: ${analyzed}/${total}`);
      assert(latest.ply === analyzed, `Latest ply matches progress ${latest.ply}`);
    },
    undefined,
    mockEngine
  );

  assert(progressCalls === 4, `Progress callback was invoked 4 times (got ${progressCalls})`);
  assert(review.totalPlies === 4, `Review evaluated 4 plies (got ${review.totalPlies})`);
  assert(review.evaluations.length === 4, 'Evaluations list has 4 elements');
  assert(typeof review.whiteAccuracy === 'number' && review.whiteAccuracy >= 0 && review.whiteAccuracy <= 100, 'White accuracy in [0, 100]');
  assert(typeof review.blackAccuracy === 'number' && review.blackAccuracy >= 0 && review.blackAccuracy <= 100, 'Black accuracy in [0, 100]');
  assert(review.evaluations[0].san === 'e4', `Ply 1 SAN is e4 (got ${review.evaluations[0].san})`);
  assert(review.evaluations[1].san === 'e5', `Ply 2 SAN is e5 (got ${review.evaluations[1].san})`);
  assert(review.evaluations[2].san === 'Nf3', `Ply 3 SAN is Nf3 (got ${review.evaluations[2].san})`);
  assert(review.evaluations[3].san === 'Nc6', `Ply 4 SAN is Nc6 (got ${review.evaluations[3].san})`);

  // Verify caching: running the exact same review again should not increase mock engine eval call count
  const initialEvalCount = mockEngine.evalCallCount;
  await analyzeGame(moves, undefined, 'standard', undefined, undefined, mockEngine);
  assert(
    mockEngine.evalCallCount === initialEvalCount,
    `Cache completely prevented duplicate engine evaluations (eval calls stayed at ${initialEvalCount})`
  );

  // Test cancellation
  let cancelAfter2 = 0;
  const cancelledReview = await analyzeGame(
    moves,
    undefined,
    'standard',
    () => {
      cancelAfter2++;
    },
    () => cancelAfter2 >= 2,
    mockEngine
  );
  assert(cancelledReview.totalPlies === 2, `Cancellation stopped after 2 moves (got ${cancelledReview.totalPlies})`);
}

// ----------------------------------------------------
// 10. Checkmate Handling
// ----------------------------------------------------
console.log('\n--- 10. Checkmate Handling in Game Review ---');
{
  clearReviewCache();
  const mockEngine = new MockStockfishEngine();

  // Scholar's Mate: 1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6?? 4. Qxf7#
  const scholarsMateMoves = [
    { from: 'e2', to: 'e4' },
    { from: 'e7', to: 'e5' },
    { from: 'f1', to: 'c4' },
    { from: 'b8', to: 'c6' },
    { from: 'd1', to: 'h5' },
    { from: 'g8', to: 'f6' },
    { from: 'h5', to: 'f7' }, // Qxf7#
  ];

  const review = await analyzeGame(scholarsMateMoves, undefined, 'standard', undefined, undefined, mockEngine);
  assert(review.totalPlies === 7, `Analyzed all 7 plies of Scholar's Mate (got ${review.totalPlies})`);

  const mateEval = review.evaluations[6]; // Last ply
  assert(mateEval.san === 'Qxf7#', `Final move was Qxf7# (got ${mateEval.san})`);
  assert(mateEval.playedEval === 10000, `Checkmate playedEval is 10000 (got ${mateEval.playedEval})`);
  assert(mateEval.classification === 'best', `Delivering checkmate is classified as best (got ${mateEval.classification})`);
}

// ----------------------------------------------------
// 11. Single Position Deep Analysis
// ----------------------------------------------------
console.log('\n--- 11. Single Position Deep Analysis ---');
{
  const mockEngine = new MockStockfishEngine();
  const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const single = await analyzeSinglePosition(startFen, 18, mockEngine);

  assert(single.fen === startFen, 'Single position analysis returns FEN');
  assert(single.depth === 18, 'Single position analysis depth is 18');
  assert(typeof single.evalScore === 'number', 'Single position evalScore is number');
  assert(single.bestMoveUci === 'e2e4', `bestMoveUci is e2e4 (got ${single.bestMoveUci})`);
  assert(single.bestMoveSan === 'e4', `bestMoveSan is e4 (got ${single.bestMoveSan})`);
  assert(Array.isArray(single.pvSan), 'Returns pvSan array');
}

console.log('\n====================================================');
console.log('   ALL CHESS REVIEW SERVICE TESTS PASSED! 🎉        ');
console.log('====================================================');
