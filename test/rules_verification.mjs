import { Chess } from 'chess.js';

function assert(condition, message) {
  if (!condition) {
    console.error(`❌ FAILED: ${message}`);
    process.exit(1);
  } else {
    console.log(`✅ PASSED: ${message}`);
  }
}

console.log('--- Testing Chess Rules & Edge Cases ---');

// 1. En Passant
{
  const chess = new Chess();
  chess.move('e4');
  chess.move('a6');
  chess.move('e5');
  chess.move('d5'); // 2-square pawn push creating e.p. target on d6
  
  const moves = chess.moves({ square: 'e5', verbose: true });
  const epMove = moves.find(m => m.to === 'd6' && m.flags.includes('e'));
  assert(!!epMove, 'En passant move is available for pawn on e5 to d6');
  
  chess.move('exd6');
  assert(!chess.get('d5'), 'Captured pawn on d5 is removed after en passant');
  assert(chess.get('d6')?.type === 'p' && chess.get('d6')?.color === 'w', 'White pawn now on d6');
}

// 2. Castling (Kingside & Queenside)
{
  const chess = new Chess();
  // Open lines for kingside castling
  chess.move('e4'); chess.move('e5');
  chess.move('Nf3'); chess.move('Nc6');
  chess.move('Bc4'); chess.move('Bc5');
  
  const whiteMoves = chess.moves({ square: 'e1', verbose: true });
  const kingsideCastle = whiteMoves.find(m => m.flags.includes('k'));
  assert(!!kingsideCastle, 'Kingside castling (O-O) is legally allowed when path is clear');
  
  chess.move('O-O');
  assert(chess.get('g1')?.type === 'k' && chess.get('f1')?.type === 'r', 'King on g1 and Rook on f1 after O-O');
}

// 3. Castling Through Check is ILLEGAL
{
  // Position where f1 (the transit square for O-O) is attacked by black bishop on a6
  const chess = new Chess('r3k2r/8/b7/8/8/8/8/R3K2R w KQkq - 0 1');
  const moves = chess.moves({ square: 'e1', verbose: true });
  const kingsideCastle = moves.find(m => m.flags.includes('k'));
  assert(!kingsideCastle, 'Castling through check (f1 attacked) is strictly illegal');
  
  // Queenside castling where d1 is not attacked
  const queensideCastle = moves.find(m => m.flags.includes('q'));
  assert(!!queensideCastle, 'Queenside castling (O-O-O) is legal when passage is safe');
}

// 4. Castling While in Check is ILLEGAL
{
  // Black king on a8, black rook on e8 checking White king on e1
  const chess = new Chess('k3r3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  assert(chess.inCheck(), 'White King is currently in check');
  const moves = chess.moves({ square: 'e1', verbose: true });
  const kingsideCastle = moves.find(m => m.flags.includes('k'));
  const queensideCastle = moves.find(m => m.flags.includes('q'));
  assert(!kingsideCastle && !queensideCastle, 'Cannot castle out of check');
}

// 5. Absolute Pin (pinned piece cannot move to expose King)
{
  // Black king on a8, White King on e1, White Knight on e2, Black Rook on e8
  const chess = new Chess('k3r3/8/8/8/8/8/4N3/4K3 w - - 0 1');
  const knightMoves = chess.moves({ square: 'e2' });
  assert(knightMoves.length === 0, 'Pinned knight on e2 has 0 legal moves because King would be exposed');
}

// 6. Pawn Promotion
{
  const chess = new Chess('8/4P3/8/8/8/8/8/k3K3 w - - 0 1');
  const moves = chess.moves({ square: 'e7', verbose: true });
  assert(moves.length === 4, 'Promoting pawn has 4 promotion choices (q, r, b, n)');
  assert(moves.every(m => m.flags.includes('p')), 'All promotion moves are flagged with p');
  
  chess.move({ from: 'e7', to: 'e8', promotion: 'n' }); // Underpromote to Knight
  assert(chess.get('e8')?.type === 'n', 'Pawn successfully promoted to Knight');
}

// 7. Checkmate Detection
{
  const chess = new Chess();
  // Scholar\'s Mate
  chess.move('e4'); chess.move('e5');
  chess.move('Qh5'); chess.move('Nc6');
  chess.move('Bc4'); chess.move('Nf6');
  chess.move('Qxf7#');
  assert(chess.isCheckmate(), 'Scholar\'s Mate correctly detected as checkmate');
}

// 8. Stalemate Detection
{
  // Classic king in corner stalemate
  const chess = new Chess('k7/2Q5/1K6/8/8/8/8/8 b - - 0 1');
  assert(chess.isStalemate(), 'Stalemate correctly detected (King has no legal moves and is not in check)');
  assert(chess.isDraw(), 'Stalemate is recognized as a draw');
}

// 9. Insufficient Material Detection
{
  const chess = new Chess('8/8/8/4k3/8/8/8/4K3 w - - 0 1'); // K vs K
  assert(chess.isInsufficientMaterial(), 'King vs King correctly detected as insufficient material');
  
  const chessKB = new Chess('8/8/8/4k3/8/8/4B3/4K3 w - - 0 1'); // K+B vs K
  assert(chessKB.isInsufficientMaterial(), 'King + Bishop vs King correctly detected as insufficient material');
}

console.log('\n🎉 ALL CHESS RULES & EDGE CASE TESTS PASSED PERFECTLY!\n');
